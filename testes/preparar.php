<?php
// Só para a cópia de teste: troca o código de acesso por TEST-CODE-0000.
$f = $argv[1]; $s = file_get_contents($f);
$h = password_hash('TEST-CODE-0000', PASSWORD_DEFAULT);
$s = preg_replace_callback("/const CODIGO_PRIMEIRO_ACESSO_HASH = .*;/", fn($m) => "const CODIGO_PRIMEIRO_ACESSO_HASH = '" . $h . "';", $s);
file_put_contents($f, $s);
