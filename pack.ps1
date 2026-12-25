# 最新のコミットから、解凍して start.cmd で起動できる一式を releases に作る。
# 必要なときに pack.cmd をダブルクリックして作る。
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem

$root = $PSScriptRoot
$name = git -C $root log -1 --date=format:%Y-%m-%d --format=KomaDot_%cd_%h
if ($LASTEXITCODE) { throw 'コミットの情報を読めませんでした。' }
if (git -C $root status --porcelain) { Write-Output '注意： まだコミットしていない変更があります。zipには入りません。' }
Write-Output "最新のコミットから一式を作ります： $name"
$zip = "$root\releases\$name.zip"
if (Test-Path $zip) { Write-Output "作成済みです： $zip"; exit 0 }
foreach ($needed in '.tools\node\node.exe', 'node_modules\vite\bin\vite.js') {
  if (-not (Test-Path "$root\$needed")) { throw "起動に必要なファイルがありません： $needed" }
}

New-Item -ItemType Directory -Force "$root\releases" | Out-Null
# 途中で失敗したものを完成品と間違えないよう、できてから名前を変える
$work = "$zip.tmp"
try {
  git -C $root archive --format=zip --prefix=KomaDot/ -o $work HEAD
  if ($LASTEXITCODE) { throw 'Gitからファイルを取り出せませんでした。' }
  $archive = [IO.Compression.ZipFile]::Open($work, 'Update')
  try {
    # Gitで管理していない、起動に必要なもの
    foreach ($folder in '.tools\node', 'node_modules') {
      foreach ($file in Get-ChildItem "$root\$folder" -Recurse -File -Force) {
        $entry = $file.FullName.Substring($root.Length + 1).Replace('\', '/')
        if ($entry -match '^node_modules/\.vite') { continue }
        [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $file.FullName, "KomaDot/$entry")
      }
    }
  } finally { $archive.Dispose() }
  Move-Item $work $zip
} finally {
  if (Test-Path $work) { Remove-Item $work }
}
Write-Output ('一式を作りました： {0}（{1:N1}MB）' -f $zip, ((Get-Item $zip).Length / 1MB))
