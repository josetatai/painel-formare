<?php
// Diagnóstico TEMPORÁRIO do que a Kiwify manda no webhook e na API de vendas.
// Objetivo: descobrir em qual campo vem a resposta de uma pergunta do checkout (ex.: "Você atua na área pública?").
// Privacidade: o corpo de cada aviso fica só no banco do servidor (fora da pasta pública), nunca aparece inteiro na tela,
// CPF, endereço, cartão e senhas são trocados por [oculto] antes de gravar, e o registro desliga sozinho na data abaixo.

// Depois desta data o painel para de registrar (para estender, mudar a data aqui).
const LOG_WEBHOOK_ATE = '2027-01-10';
const LOG_WEBHOOK_DIAS_GUARDADOS = 14;
const LOG_WEBHOOK_MAXIMO = 300;
const PADRAO_SENSIVEL = '/(cpf|cnpj|document|doc_|tax_?id|address|street|neighbo|zip|postal|complement|card|cvv|password|senha|secret|token|birth|nascimento)/i';

function log_webhook_ligado(): bool
{
    return date('Y-m-d') <= LOG_WEBHOOK_ATE && ajuste('log_webhook', 'on') !== 'off';
}

// Troca por [oculto] o que for CPF, endereço, cartão, senha ou token (pelo nome do campo).
function mascarar_sensivel($v, ?string $chave = null)
{
    if ($chave !== null && preg_match(PADRAO_SENSIVEL, $chave) && $v !== null && $v !== '' && $v !== []) return '[oculto]';
    if (is_array($v)) {
        $o = [];
        foreach ($v as $k => $x) $o[$k] = mascarar_sensivel($x, (string)$k);
        return $o;
    }
    return $v;
}

function registrar_corpo(string $origem, string $pedido, string $evento, array $dados): void
{
    try {
        if (!log_webhook_ligado()) return;
        $json = json_encode(mascarar_sensivel($dados), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PARTIAL_OUTPUT_ON_ERROR);
        if ($json === false || $json === '') return;
        if (strlen($json) > 65536) $json = json_encode(['_cortado' => true, 'inicio' => mb_substr($json, 0, 60000)], JSON_UNESCAPED_UNICODE);
        db()->prepare('INSERT INTO webhook_corpos (recebido_em, origem, pedido, evento, corpo) VALUES (?, ?, ?, ?, ?)')
            ->execute([date('Y-m-d H:i:s'), $origem, mb_substr($pedido, 0, 80), mb_substr($evento, 0, 60), $json]);
        db()->prepare('DELETE FROM webhook_corpos WHERE recebido_em < ?')->execute([date('Y-m-d H:i:s', time() - LOG_WEBHOOK_DIAS_GUARDADOS * 86400)]);
        db()->exec('DELETE FROM webhook_corpos WHERE id NOT IN (SELECT id FROM webhook_corpos ORDER BY id DESC LIMIT ' . LOG_WEBHOOK_MAXIMO . ')');
    } catch (Throwable $e) {
        // O diagnóstico nunca pode atrapalhar o recebimento da venda.
    }
}

function sem_acento(string $s): string
{
    return strtr(mb_strtolower($s), ['á' => 'a', 'à' => 'a', 'â' => 'a', 'ã' => 'a', 'ä' => 'a', 'é' => 'e', 'ê' => 'e', 'è' => 'e', 'í' => 'i', 'ì' => 'i',
        'ó' => 'o', 'ô' => 'o', 'õ' => 'o', 'ò' => 'o', 'ú' => 'u', 'ù' => 'u', 'ü' => 'u', 'ç' => 'c']);
}

// Percorre o corpo e diz onde está a pergunta "Você atua na área pública?" e as respostas possíveis.
// Devolve: achados (caminho e texto da pergunta/resposta), parecidos (campos com nome de formulário, sem mostrar o valor) e chaves (só nomes).
function varrer_corpo($dados): array
{
    $achados = [];
    $parecidos = [];
    $chaves = [];
    $andar = function ($v, string $caminho, int $nivel) use (&$andar, &$achados, &$parecidos, &$chaves) {
        if ($nivel > 12 || count($chaves) > 600) return;
        if (is_array($v)) {
            foreach ($v as $k => $x) {
                $c = $caminho === '' ? (string)$k : $caminho . '.' . $k;
                $chaves[] = $c . (is_array($x) ? ' (grupo)' : '');
                $nk = sem_acento((string)$k);
                if (str_contains($nk, 'atua na area publica')) $achados[] = ['tipo' => 'pergunta (no nome do campo)', 'caminho' => $c, 'valor' => is_scalar($x) ? mb_substr((string)$x, 0, 120) : '(grupo)'];
                elseif (preg_match('/custom|checkout_?field|question|pergunta|campo|answer|resposta|survey/i', (string)$k)) $parecidos[] = $c . (is_array($x) ? ' (grupo)' : '');
                $andar($x, $c, $nivel + 1);
            }
            return;
        }
        if (!is_string($v)) return;
        $n = sem_acento($v);
        if (str_contains($n, 'atua na area publica')) $achados[] = ['tipo' => 'pergunta', 'caminho' => $caminho, 'valor' => mb_substr($v, 0, 120)];
        foreach (['sou servidor', 'presto servico', 'nenhum dos dois'] as $r) {
            if (str_contains($n, $r)) { $achados[] = ['tipo' => 'resposta', 'caminho' => $caminho, 'valor' => mb_substr($v, 0, 120)]; break; }
        }
    };
    $andar($dados, '', 0);
    return ['achados' => $achados, 'parecidos' => array_values(array_unique($parecidos)), 'chaves' => $chaves];
}

// Busca uma venda na API pública da Kiwify (GET /v1/sales/{id}). Só lê.
function consultar_venda_api(string $id): array
{
    if (!preg_match('/^[A-Za-z0-9_-]{6,64}$/', $id)) return ['erro' => 'Número do pedido inválido.'];
    $t = kiwify_token();
    if (isset($t['erro'])) return $t;
    $cab = ['Authorization: Bearer ' . $t['token'], 'x-kiwify-account-id: ' . (string)ajuste('kiwify_account_id'), 'Accept: application/json'];
    foreach (['?view_full_sale_details=true', ''] as $extra) {
        [$c, $j] = kiwify_http('GET', KIWIFY_API . 'sales/' . rawurlencode($id) . $extra, $cab);
        if ($c < 400 && is_array($j)) return ['dados' => $j];
    }
    return ['erro' => 'A Kiwify respondeu com erro (código ' . $c . ') para esse pedido.'];
}
