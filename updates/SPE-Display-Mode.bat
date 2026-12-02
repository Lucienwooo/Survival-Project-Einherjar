@echo off
setlocal DisableDelayedExpansion
set "SPE_DISPLAY_MODE_SCRIPT=%~f0"
set "SPE_DISPLAY_MODE_DIR=%~dp0"
chcp 65001 >nul
powershell.exe -NoLogo -NoProfile -Command "$source = [IO.File]::ReadAllText($env:SPE_DISPLAY_MODE_SCRIPT, [Text.Encoding]::UTF8); $marker = [regex]::Match($source, '(?m)^:SPE-POWERSHELL\r?$'); & ([scriptblock]::Create($source.Substring($marker.Index + $marker.Length)))"
exit /b %errorlevel%
:SPE-POWERSHELL
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$path = Join-Path $env:SPE_DISPLAY_MODE_DIR 'Runtime\CNC-Client\ddraw.ini'

function Read-RendererConfig {
    if (-not [IO.File]::Exists($path)) { throw '找不到 Runtime\CNC-Client\ddraw.ini。請將此批次檔放在 SPE 根目錄。' }
    $bytes = [IO.File]::ReadAllBytes($path)
    $encoding = [Text.Encoding]::GetEncoding(28591)
    $unicodeEncodings = @(
        [Text.UTF32Encoding]::new($false, $true, $true), [Text.UTF32Encoding]::new($true, $true, $true),
        [Text.UTF8Encoding]::new($true, $true),
        [Text.UnicodeEncoding]::new($false, $true, $true), [Text.UnicodeEncoding]::new($true, $true, $true)
    )
    foreach ($unicode in $unicodeEncodings) {
        $bom = $unicode.GetPreamble()
        if ($bytes.Length -ge $bom.Length -and [Convert]::ToBase64String($bytes, 0, $bom.Length) -eq [Convert]::ToBase64String($bom)) {
            $encoding = $unicode
            break
        }
    }
    # Preserve the original BOM, comments and line endings. Single-byte decoding also preserves legacy INI bytes.
    $text = $encoding.GetString($bytes)
    $entries = @{ ddraw = @(); sp = @(); 'sp-local' = @() }
    $section = ''
    $pattern = '(?i)(?<![^\r\n])\uFEFF?[\t ]*(?:\[(?<section>[^\]\r\n]+)\]|renderer[\t ]*=[\t ]*(?<mode>[^\s;#]*))[\t ]*(?:[;#][^\r\n]*)?(?=\r|\n|\z)'
    foreach ($entry in [regex]::Matches($text, $pattern)) {
        if ($entry.Groups['section'].Success) { $section = $entry.Groups['section'].Value.Trim() }
        elseif ($entries.ContainsKey($section)) { $entries[$section] += $entry.Groups['mode'] }
    }
    if ($entries.ddraw.Count -ne 1 -or -not $entries.ddraw[0].Value) {
        throw '[ddraw] 必須有一筆有效的 renderer 設定。原檔未變更。'
    }
    return @{ Bytes = $bytes; Text = $text; Encoding = $encoding; Entries = $entries }
}

function Show-Mode([string]$value) {
    switch ($value.ToLowerInvariant()) {
        'auto' { return 'Auto（自動選擇）' }
        'gdi' { return 'GDI' }
        default { return $value }
    }
}

function Save-RendererMode($config, [string]$mode) {
    $entry = $config.Entries.ddraw[0]
    if ($entry.Value -ieq $mode) { return $false }
    $updated = $config.Text.Remove($entry.Index, $entry.Length).Insert($entry.Index, $mode)
    $temporary = "$path.$([Guid]::NewGuid().ToString('N')).tmp"
    try {
        [IO.File]::WriteAllBytes($temporary, $config.Encoding.GetBytes($updated))
        $latest = [IO.File]::ReadAllBytes($path)
        if ([Convert]::ToBase64String($latest) -ne [Convert]::ToBase64String($config.Bytes)) {
            throw '顯示設定剛被其他程式變更，請重新讀取後再切換。'
        }
        [IO.File]::Replace($temporary, $path, [NullString]::Value)
        return $true
    }
    finally {
        if ([IO.File]::Exists($temporary)) { [IO.File]::Delete($temporary) }
    }
}

try {
    Write-Host 'SPE 顯示方式'
    while ($true) {
        $config = Read-RendererConfig
        Write-Host "`n目前設定 [ddraw]  $(Show-Mode $config.Entries.ddraw[0].Value)"
        foreach ($profile in @('sp', 'sp-local')) {
            $overrides = @($config.Entries[$profile] | Where-Object Value)
            if ($overrides.Count -gt 0) {
                $values = ($overrides | ForEach-Object { Show-Mode $_.Value }) -join '、'
                Write-Host "[$profile] 有遊戲專屬設定 $values，啟動該執行檔時優先使用。"
            }
        }
        Write-Host '1. Auto（自動選擇）    2. GDI    0. 離開'
        $choice = Read-Host '請選擇'
        if ($null -eq $choice -or $choice.Trim() -eq '0') { exit 0 }
        $mode = @{ '1' = 'auto'; '2' = 'gdi' }[$choice.Trim()]
        if ($null -eq $mode) {
            Write-Host '請輸入 1、2 或 0。'
            continue
        }
        if (Save-RendererMode $config $mode) {
            Write-Host "已儲存 $(Show-Mode $mode)。若遊戲已開啟，請關閉後重新開啟，設定才會生效。"
        }
        else { Write-Host '已是所選設定。' }
    }
}
catch {
    Write-Host "`n無法切換顯示方式。$($_.Exception.Message)"
    [void](Read-Host '按 Enter 關閉')
    exit 1
}
