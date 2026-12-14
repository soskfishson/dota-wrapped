const title = "Dota Wrapped";
const windows = {
  account: `Add-Type -AssemblyName Microsoft.VisualBasic
 [Microsoft.VisualBasic.Interaction]::InputBox('Steam ID / Dota ID','Dota Wrapped')`,
  source: `$r=[Windows.Forms.MessageBox]::Show("Да — папка реплеев. Нет — база Belowminus.","Dota Wrapped","YesNoCancel")
 if($r -eq 'Yes'){'DEM'}elseif($r -eq 'No'){'SQLite'}`,
  directory: `$d=New-Object Windows.Forms.FolderBrowserDialog
 if($d.ShowDialog() -eq 'OK'){$d.SelectedPath}`,
  database: `$d=New-Object Windows.Forms.OpenFileDialog
 $d.Filter='Belowminus|*.sqlite;*.db'
 if($d.ShowDialog() -eq 'OK'){$d.FileName}`,
  save: `$d=New-Object Windows.Forms.SaveFileDialog
 $d.FileName='season.dwr.json'
 if($d.ShowDialog() -eq 'OK'){$d.FileName}`,
  preview: `$form=New-Object Windows.Forms.Form
 $form.Text='Dota Wrapped'
 $form.Width=750
 $form.Height=620
 $box=New-Object Windows.Forms.TextBox
 $box.Multiline=$true
 $box.ReadOnly=$true
 $box.ScrollBars='Vertical'
 $box.Dock='Fill'
 $box.Text=[Console]::In.ReadToEnd()
 $button=New-Object Windows.Forms.Button
 $button.Dock='Bottom'
 $button.Text='Сохранить JSON'
 $button.Height=50
 $button.DialogResult='OK'
 $form.Controls.Add($box)
 $form.Controls.Add($button)
 if($form.ShowDialog() -eq 'OK'){'OK'}`,
  info: `[Windows.Forms.MessageBox]::Show([Console]::In.ReadToEnd(),'Dota Wrapped')`,
};
const linux = {
  account: ["--entry", "--text=Steam ID или ID друга"],
  source: ["--list", "--column=Источник", "DEM", "SQLite"],
  directory: ["--file-selection", "--directory"],
  database: ["--file-selection", "--file-filter=Belowminus | *.sqlite *.db"],
  save: ["--file-selection", "--save", "--filename=season.dwr.json"],
  preview: [
    "--text-info",
    "--width=740",
    "--height=630",
    "--ok-label=Сохранить JSON",
  ],
  info: ["--info", "--no-markup", "--text="],
};
export class Cancelled extends Error {}
export function dialog(key: keyof typeof windows, message = "") {
  const win = process.platform === "win32";
  const script =
    "[Console]::InputEncoding=[Console]::OutputEncoding=[Text.Encoding]::UTF8;Add-Type -AssemblyName System.Windows.Forms;" +
    windows[key];
  const command = win
    ? ["powershell.exe", "-NoProfile", "-STA", "-Command", script]
    : [
        "zenity",
        "--title=" + title,
        ...(key === "info"
          ? ["--info", "--no-markup", "--text=" + message]
          : linux[key]),
      ];
  const result = Bun.spawnSync(command, {
    stdin: Buffer.from(message),
    stdout: "pipe",
    stderr: "pipe",
  });
  const value = result.stdout.toString().trim();
  if (
    result.exitCode !== 0 ||
    (!value && key !== "info" && (win || key !== "preview"))
  )
    throw new Cancelled();
  return value;
}
