# 쿨메신저 창을 대신 눌러 쪽지 열기(읽음)·답장창에 글 넣기·첨부파일 받기 — coolmsg/remote.js 가 부름
# 쿨메신저 5.73.80.2 에서 확인한 창 구조 (2026-12-21, 선생님 PC):
#   메인 창 '#32770' 제목 'COOLMESSENGER', 메시지 관리함 단추 3016
#   메시지 관리함 '#32770' 제목 '메시지 관리함' 또는 'N개의 안읽은 메시지', 쪽지 목록 SysListView32 3195,
#     행의 MSAA 설명(accDescription)에 받은 시각이 들어 있음, 열린 쪽지 제목 Edit 4362, 회신 단추 3314,
#     받은 쪽지함 전체로 바꾸기 4338→4337, 잠기면 '잠금풀기' 창
#   관리함이 닫혀 있다가 열리면 맨 위 안 읽은 쪽지를 저절로 엶(읽음 처리) → 다른 안 읽은 쪽지가 있으면 열지 않음
#   답장창 '#32770' 제목 '메시지 전송', 본문은 내장 브라우저(Chrome_RenderWidgetHostHWND), 보내기 3249(send 가 참일 때만, 받는 사람·본문을 확인한 뒤 한 번 누름)
#   첨부 칸(2026-12-22 확인): 관리함 안 #32770 바로 아래 'Afx:…' 칸, 글자 '이름 (12 KB)'. 두 번 누름 신호로 받기 시작(한 번은 반응 없음)
#     받기 창 제목 '파일 다운로드 중'→'파일 다운로드 완료'(저절로 닫힘), 같은 이름이 있으면 '같은 이름을 가진 파일이 이미…' 창(3379 받기취소)
# 인자: base64(UTF-8 JSON) { action:'prepare'|'read'|'reply'|'download', recvAt:'YYYY/MM/DD hh:mm:ss', title, text, othersUnread, newest, file, size, fileCount, alsoDirs, send, sender, senderId }
# 결과: 마지막 줄에 JSON 한 줄 { ok, error?, code?, pasted?, why?, sent? }  sent: true 보냄 / 'unknown' 눌렀지만 확인 안 됨 / 없음 안 보냄
param([Parameter(Mandatory=$true)][string]$Arg)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
# 어디까지 갔는지 기록 (이름·제목은 남기지 않음). remote.js 가 coolmsg-remote.log 에 적음
$script:trace = @(); $script:clock = [Diagnostics.Stopwatch]::StartNew()
function Note([string]$step,[IntPtr]$w = [IntPtr]::Zero) {
  $t = "$($script:clock.ElapsedMilliseconds)ms $step"
  if ($w -ne [IntPtr]::Zero) {
    $l = Get-CoolChild $w 3195
    $n = 'none'; $vis = $false; if ($l) { $n = [TwCool]::Count($l); $vis = [TwCool]::IsWindowVisible($l) }
    $t += " hwnd=$w unreadView=$([TwCool]::Txt($w) -match '안읽은') visible=$([TwCool]::IsWindowVisible($w)) iconic=$([TwCool]::IsIconic($w)) rows=$n listVisible=$vis"
  }
  $script:trace += $t
}
function Done($o) { $o.trace = @($script:trace) + "$($script:clock.ElapsedMilliseconds)ms end"; [Console]::Out.WriteLine((ConvertTo-Json -Compress -InputObject $o)); exit 0 }
trap { Done @{ ok = $false; error = "$($_.Exception.Message)" } }

$req = ConvertFrom-Json ([System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($Arg)))
if (-not $req.recvAt -and $req.action -ne 'prepare') { throw '쪽지 받은 시각을 몰라서 쿨메신저에서 찾을 수 없어요.' }

Add-Type -AssemblyName Accessibility,System.Windows.Forms
if (-not ('TwCool' -as [type])) {
Add-Type -ReferencedAssemblies Accessibility -TypeDefinition @'
using System; using System.Text; using System.Collections.Generic; using System.Runtime.InteropServices; using Accessibility;
public class TwCool {
  delegate bool CB(IntPtr h, IntPtr l);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L,T,R,B; }
  [StructLayout(LayoutKind.Sequential)] public struct PT { public int X,Y; }
  [StructLayout(LayoutKind.Sequential)] struct LII { public uint cb, t; }
  [DllImport("user32.dll")] static extern bool EnumWindows(CB c, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr p, CB c, IntPtr l);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int InternalGetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern int GetDlgCtrlID(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetParent(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool PostMessageW(IntPtr h,uint m,IntPtr w,IntPtr l);
  [DllImport("user32.dll",EntryPoint="SendMessageTimeoutW")] static extern IntPtr SMT(IntPtr h, uint m, IntPtr w, IntPtr l, uint f, uint t, out IntPtr r);
  [DllImport("oleacc.dll")] static extern int AccessibleObjectFromWindow(IntPtr h,uint id,ref Guid g,[MarshalAs(UnmanagedType.IUnknown)] out object o);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] static extern bool ShowWindowAsync(IntPtr h,int c);
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h,IntPtr after,int x,int y,int w,int hh,uint f);
  // 선생님 앞을 가리지 않게 맨 뒤로 (크기·위치 그대로, 활성화 안 함). Unfold: 최소화된 창을 활성화 없이 펼침
  public static void Behind(IntPtr h){ SetWindowPos(h,(IntPtr)1,0,0,0,0,0x4013); }
  public static void Unfold(IntPtr h){ ShowWindowAsync(h,4); }
  [DllImport("user32.dll")] static extern bool BringWindowToTop(IntPtr h);
  [DllImport("user32.dll")] static extern bool AttachThreadInput(uint a,uint b,bool on);
  [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(PT p);
  [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h,uint f);
  [DllImport("user32.dll")] public static extern bool GetCursorPos(out PT p);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x,int y);
  [DllImport("user32.dll")] static extern void mouse_event(uint f,int x,int y,uint d,UIntPtr e);
  [DllImport("user32.dll")] static extern void keybd_event(byte v,byte s,uint f,UIntPtr e);
  [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref LII l);
  public static string Cls(IntPtr h){ var s=new StringBuilder(256); GetClassName(h,s,256); return s.ToString(); }
  public static string Txt(IntPtr h){ var s=new StringBuilder(512); InternalGetWindowText(h,s,512); return s.ToString(); }
  public static List<IntPtr> Top(uint pid){ var o=new List<IntPtr>(); EnumWindows((h,l)=>{ uint p; GetWindowThreadProcessId(h,out p); if(p==pid) o.Add(h); return true; },IntPtr.Zero); return o; }
  public static List<IntPtr> Kids(IntPtr w){ var o=new List<IntPtr>(); EnumChildWindows(w,(h,l)=>{ o.Add(h); return true; },IntPtr.Zero); return o; }
  public static int Q(IntPtr h,uint m,long w,long l){ IntPtr r; SMT(h,m,(IntPtr)w,(IntPtr)l,2,2000,out r); return (int)r.ToInt64(); }
  // 목록 줄 수. 창이 대답하지 않으면 -1 (빈 목록 0과 구분)
  public static int Count(IntPtr h){ IntPtr r; return SMT(h,0x1004,IntPtr.Zero,IntPtr.Zero,2,2000,out r)==IntPtr.Zero ? -1 : (int)r.ToInt64(); }
  static IAccessible Acc(IntPtr h){ var g=new Guid("618736E0-3C3D-11CF-810C-00AA00389B71"); object o; return AccessibleObjectFromWindow(h,0xFFFFFFFC,ref g,out o)==0 ? o as IAccessible : null; }
  public static string RowDesc(IntPtr h,int i){ try{ return Acc(h).get_accDescription(i)??""; }catch{ return ""; } }
  public static string RowName(IntPtr h,int i){ try{ return Acc(h).get_accName(i)??""; }catch{ return ""; } }
  [DllImport("user32.dll")] static extern bool ScreenToClient(IntPtr h,ref PT p);
  [DllImport("user32.dll",CharSet=CharSet.Unicode,EntryPoint="SendMessageTimeoutW")] static extern IntPtr SMTS(IntPtr h, uint m, IntPtr w, StringBuilder l, uint f, uint t, out IntPtr r);
  public static string EditText(IntPtr h){ var s=new StringBuilder(1024); IntPtr r; SMTS(h,0x0D,(IntPtr)1024,s,2,2000,out r); return s.ToString(); }
  // 줄 선택(accSelect)만으로는 쪽지가 열리지 않아서 그 줄을 실제로 누름 (WM_LBUTTONDOWN/UP)
  public static bool ClickRow(IntPtr h,int i){ int l,t,w,hh; Acc(h).accLocation(out l,out t,out w,out hh,i); var p=new PT(); p.X=l+30; p.Y=t+hh/2; ScreenToClient(h,ref p); RECT r; GetWindowRect(h,out r); if(hh<=0||p.Y<20||p.Y>r.B-r.T) return false; var lp=(IntPtr)((p.Y<<16)|(p.X&0xFFFF)); PostMessageW(h,0x201,(IntPtr)1,lp); PostMessageW(h,0x202,IntPtr.Zero,lp); return true; }
  public static uint IdleMs(){ var l=new LII(); l.cb=8; GetLastInputInfo(ref l); return (uint)Environment.TickCount-l.t; }
  public static IntPtr RootAt(int x,int y){ var p=new PT(); p.X=x; p.Y=y; return GetAncestor(WindowFromPoint(p),2); }
  public static bool Front(IntPtr h){ if(SetForegroundWindow(h) && GetForegroundWindow()==h) return true; uint d; uint f=GetWindowThreadProcessId(GetForegroundWindow(),out d), me=GetCurrentThreadId(); AttachThreadInput(me,f,true); BringWindowToTop(h); SetForegroundWindow(h); AttachThreadInput(me,f,false); System.Threading.Thread.Sleep(150); return GetForegroundWindow()==h; }
  public static void Click(int x,int y){ SetCursorPos(x,y); mouse_event(2,0,0,0,UIntPtr.Zero); mouse_event(4,0,0,0,UIntPtr.Zero); }
  public static void Ctrl(byte k){ keybd_event(0x11,0,0,UIntPtr.Zero); keybd_event(k,0,0,UIntPtr.Zero); keybd_event(k,0,2,UIntPtr.Zero); keybd_event(0x11,0,2,UIntPtr.Zero); }
}
'@
}

$proc = Get-Process CoolMessenger -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $proc) { throw '쿨메신저가 켜져 있지 않아요. 쿨메신저에 로그인한 뒤 다시 해 주세요.' }
$cp = [uint32]$proc.Id

function Get-CoolChild([IntPtr]$W,[int]$Id){ [TwCool]::Kids($W) | Where-Object { [TwCool]::GetDlgCtrlID($_) -eq $Id } | Select-Object -First 1 }
function Get-CoolMain { [TwCool]::Top($cp) | Where-Object { [TwCool]::Cls($_) -eq '#32770' -and [TwCool]::Txt($_) -eq 'COOLMESSENGER' } | Select-Object -First 1 }
function Get-CoolManager { foreach($h in [TwCool]::Top($cp)){ if([TwCool]::IsWindowVisible($h) -and [TwCool]::Cls($h) -eq '#32770' -and [TwCool]::Txt($h) -match '메시지 관리함|안읽은 메시지' -and (Get-CoolChild $h 3195)){ return $h } } }
function Get-CoolReply { [TwCool]::Top($cp) | Where-Object { [TwCool]::IsWindowVisible($_) -and [TwCool]::Cls($_) -eq '#32770' -and [TwCool]::Txt($_) -eq '메시지 전송' } }
function Wait-Cool([scriptblock]$Test,[int]$Ms=5000){ $sw=[Diagnostics.Stopwatch]::StartNew(); while($sw.ElapsedMilliseconds -lt $Ms){ $r=& $Test; if($r){ return $r }; Start-Sleep -Milliseconds 50 } }
function Invoke-CoolButton([IntPtr]$W,[int]$Id){
  if ($Id -eq 3249 -and -not $script:okToSend) { throw '확인하지 않은 답장은 보내지 않아요.' }
  $b = Get-CoolChild $W $Id; if (-not $b) { throw "쿨메신저 단추($Id)를 찾지 못했어요. 쿨메신저가 업데이트됐을 수 있어요." }
  [void][TwCool]::PostMessageW([TwCool]::GetParent($b),0x111,[IntPtr]$Id,$b)   # WM_COMMAND, BN_CLICKED
}
$norm = { param($s) ($s -replace '\s+','') }

# ---------- 잠금 확인 ----------
if ([TwCool]::Top($cp) | Where-Object { [TwCool]::IsWindowVisible($_) -and [TwCool]::Cls($_) -eq '#32770' -and [TwCool]::Txt($_) -eq '잠금풀기' }) { throw '쿨메신저가 잠겨 있어요. 잠금을 풀고 다시 해 주세요.' }

# ---------- 메시지 관리함 열기 ----------
# 관리함을 새로 열면 쿨메신저가 맨 위(가장 최근) 안 읽은 쪽지를 저절로 열어 버림
# → 그 쪽지가 고른 쪽지이거나 위젯에서 이미 본 쪽지(newest)일 때, 또는 다른 안 읽은 쪽지가 없을 때만 엶
$canOpen = [int]$req.othersUnread -eq 0 -or [bool]$req.newest
function Open-Manager {
  $front = [TwCool]::GetForegroundWindow()
  $main = Get-CoolMain
  if (-not $main) { throw '쿨메신저 메인 창을 찾지 못했어요. 쿨메신저에 로그인돼 있는지 확인해 주세요.' }
  Invoke-CoolButton $main 3016
  $w = Wait-Cool { Get-CoolManager }
  if (-not $w) { throw '쿨메신저 메시지 관리함이 열리지 않았어요.' }
  # 열린 관리함은 맨 뒤로 보내고, 쓰던 창을 다시 앞으로
  [TwCool]::Behind($w)
  if ($front -ne [IntPtr]::Zero) { [void][TwCool]::Front($front) }
  Note 'open' $w
  $w
}
$m = Get-CoolManager
if ($m) { Note 'found' $m }
else {
  if (-not $canOpen) { Done @{ ok = $false; code = 'managerClosed'; error = "쿨메신저에 안 읽은 쪽지가 $($req.othersUnread)개 더 있어서, 관리함을 열면 그 쪽지까지 읽음이 될 수 있어 멈췄어요. 가장 최근 쪽지를 먼저 열면 이어서 할 수 있어요." } }
  $m = Open-Manager
}
# 미리 열어 두기: 열려 있는지만 확인하고 아무 쪽지도 누르지 않음
if ($req.action -eq 'prepare') { Done @{ ok = $true } }
if ([TwCool]::IsIconic($m)) { [TwCool]::Unfold($m); [void](Wait-Cool { -not [TwCool]::IsIconic($m) } 2000); [TwCool]::Behind($m); Start-Sleep -Milliseconds 300 }
$list = Get-CoolChild $m 3195
[void](Wait-Cool { [TwCool]::Count($list) -gt 0 } 2000)
Note 'list' $m

# ---------- 쪽지 찾기: 받은 쪽지함에서 받은 시각(+제목) 으로 정확히 1건 ----------
# 첫 열 머리글이 '보낸사람'이면 받은 쪽지함, '받은사람'이면 보낸 쪽지함
function Test-Received { $hd = [TwCool]::Kids($list) | Select-Object -First 1; $hd -and [TwCool]::RowName($hd,1) -eq '보낸사람' }
function Find-Rows {
  $n = [Math]::Min(1000, [TwCool]::Q($list,0x1004,0,0)); $found = @()
  for ($i = 1; $i -le $n; $i++) { if ([TwCool]::RowDesc($list,$i).Contains($req.recvAt)) { $found += $i } }
  if ($found.Count -gt 1 -and $req.title) {
    $t = & $norm $req.title
    $byTitle = @($found | Where-Object { (& $norm ([TwCool]::RowName($list,$_) + [TwCool]::RowDesc($list,$_))).Contains($t) })
    if ($byTitle.Count -eq 1) { $found = $byTitle }
  }
  ,$found
}
# 막 연 관리함은 안 읽은 쪽지만 보여 주고, 보낸 쪽지함이 열려 있을 수도 있음 → 받은 쪽지 전체로 바꾸기
function Show-AllReceived {
  Invoke-CoolButton $m 4338; Start-Sleep -Milliseconds 1200
  Invoke-CoolButton $m 4337; Start-Sleep -Milliseconds 1200
  $script:list = Get-CoolChild $m 3195
  [void](Wait-Cool { [TwCool]::Count($script:list) -gt 0 } 2000)
  Note 'tab' $m
}
$hit = @()
if (Test-Received) { $hit = Find-Rows }
if ($hit.Count -eq 0) {
  Show-AllReceived
  if ([TwCool]::Count($list) -le 0) {
    # 열려 있던 관리함의 목록이 빈 채로 멈춰 있는 때가 있음(2026-12-23 학교 PC, 까닭은 모름) → 닫고 새로 열면 안 읽은 쪽지부터 다시 채워짐
    if (-not $canOpen) { Done @{ ok = $false; code = 'managerClosed'; error = '쿨메신저 관리함 목록이 비어 있어 지금은 할 수 없어요. 가장 최근 쪽지를 먼저 열면 이어서 할 수 있어요.' } }
    [void][TwCool]::PostMessageW($m,0x10,[IntPtr]::Zero,[IntPtr]::Zero)   # WM_CLOSE
    if (-not (Wait-Cool { -not (Get-CoolManager) } 3000)) { throw '비어 있는 쿨메신저 관리함을 닫지 못했어요.' }
    $m = Open-Manager
    $list = Get-CoolChild $m 3195
    [void](Wait-Cool { [TwCool]::Count($list) -gt 0 })
    Note 'reopen' $m
    # 이미 읽은 쪽지(답장·첨부 받기)는 안 읽은 쪽지 보기에 없음
    if ((Find-Rows).Count -eq 0) { Show-AllReceived }
  }
  if (-not (Test-Received)) { throw '쿨메신저 받은 쪽지함을 열지 못했어요.' }
  $hit = Find-Rows
}
if ($hit.Count -eq 0) { throw '쿨메신저 메시지 관리함에서 이 쪽지를 찾지 못했어요. 관리함 목록이 걸러져 있을 수 있어요.' }
if ($hit.Count -ne 1) { throw "같은 시각에 받은 쪽지가 $($hit.Count)개라 어느 것인지 몰라 멈췄어요." }

# ---------- 열기: 그 줄을 눌러 쿨메신저가 열게 함 (→ 읽음 처리) ----------
# 이미 선택된 줄이어도 꼭 누름. 열린 쪽지 제목이 그 줄과 맞는지 확인해야 엉뚱한 쪽지에 답장하지 않음
$row = $hit[0]
[void][TwCool]::Q($list,0x1013,$row-1,0)   # LVM_ENSUREVISIBLE
if (-not [TwCool]::RowDesc($list,$row).Contains($req.recvAt)) { throw '그 사이 쿨메신저 목록이 바뀌어 멈췄어요. 다시 해 주세요.' }
if (-not [TwCool]::ClickRow($list,$row)) { throw '쿨메신저 메시지 관리함에서 그 쪽지 줄을 누르지 못했어요.' }
Start-Sleep -Milliseconds 400
$titleBox = Get-CoolChild $m 4362
$shown = Wait-Cool { $x = [TwCool]::EditText($titleBox).Trim(); ([TwCool]::Q($list,0x100C,-1,2) + 1) -eq $row -and $x -and [TwCool]::RowDesc($list,$row).Contains($x) } 2500
if (-not $shown -or -not [TwCool]::RowDesc($list,$row).Contains($req.recvAt)) { throw '고른 쪽지가 열렸는지 확인되지 않아 멈췄어요.' }

if ($req.action -eq 'read') {
  # 관리함은 닫지 않고 둠: 다시 열 때 맨 위 안 읽은 쪽지가 저절로 읽음이 되는 걸 피하려고
  Done @{ ok = $true }
}

# ---------- 첨부파일 받기 ----------
if ($req.action -eq 'download') {
  $name = [string]$req.file; $size = [long]$req.size
  if (-not $name -or $name -ne [IO.Path]::GetFileName($name)) { throw '첨부파일 이름을 읽지 못했어요.' }
  # 저장 폴더는 쿨메신저 설정에서 바뀔 수 있어 받을 때마다 새로 읽음
  $down = (Get-ItemProperty 'HKCU:\Software\Jiransoft\CoolMsg50\Option\GetFile' -ErrorAction SilentlyContinue).DownPath
  if (-not $down -or -not (Test-Path -LiteralPath $down)) { throw '쿨메신저에 설정된 저장 폴더를 찾지 못했어요. 쿨메신저 환경설정에서 받는 폴더를 확인해 주세요.' }
  $target = Join-Path $down $name
  if (Test-Path -LiteralPath $target) {
    if (-not $size -or (Get-Item -LiteralPath $target).Length -eq $size) { Done @{ ok = $true; path = $target } }
    throw "저장 폴더에 이름은 같고 크기가 다른 파일이 있어서 덮어쓰지 않고 멈췄어요. 쿨메신저에서 직접 받아 주세요."
  }
  # 위젯이 저장 폴더 설정을 바꾼 직후엔 쿨메신저가 예전 폴더에 받을 수 있어 그 자리도 봄. 전부터 있던 파일로 착각하지 않게 크기가 맞거나 새로 생긴 것만
  $targets = @($target)
  foreach ($d in @($req.alsoDirs)) {
    if (-not $d -or -not (Test-Path -LiteralPath $d)) { continue }
    $p = Join-Path $d $name
    if ($targets -contains $p) { continue }
    if ((Test-Path -LiteralPath $p) -and (-not $size -or (Get-Item -LiteralPath $p).Length -ne $size)) { continue }
    $targets += $p
  }
  function Get-CoolDialog([string]$Like){ [TwCool]::Top($cp) | Where-Object { [TwCool]::IsWindowVisible($_) -and [TwCool]::Cls($_) -eq '#32770' -and [TwCool]::Txt($_) -like $Like } | Select-Object -First 1 }
  if ((Get-CoolDialog '같은 이름을 가진 파일이*') -or (Get-CoolDialog '파일 다운로드*')) { throw '쿨메신저에서 다른 파일을 받는 중이에요. 끝난 뒤 다시 해 주세요.' }
  function Get-CoolChips { [TwCool]::Kids($m) | Where-Object { [TwCool]::IsWindowVisible($_) -and [TwCool]::Cls($_) -like 'Afx:*' -and [TwCool]::Cls([TwCool]::GetParent($_)) -eq '#32770' -and [TwCool]::Txt($_) -match '\([\d.,]+ ?([KMG]?B|Bytes?)\)$' } }
  $chip = @(Wait-Cool { Get-CoolChips | Where-Object { [TwCool]::Txt($_).StartsWith($name + ' (') } } 3000)
  # 긴 이름이 줄여서 보일 수 있음: 첨부가 하나뿐인 쪽지면 하나뿐인 첨부 칸을 씀
  if ($chip.Count -eq 0 -and [int]$req.fileCount -eq 1) { $chip = @(Get-CoolChips) }
  if ($chip.Count -ne 1) { throw '쿨메신저 쪽지 창에서 이 첨부파일을 찾지 못했어요. 쿨메신저에서 직접 받아 주세요.' }
  if (-not [TwCool]::RowDesc($list,$row).Contains($req.recvAt)) { throw '그 사이 쿨메신저 목록이 바뀌어 멈췄어요. 다시 해 주세요.' }
  $lp = [IntPtr]((11 -shl 16) -bor 40)
  [void][TwCool]::PostMessageW($chip[0],0x203,[IntPtr]1,$lp)   # WM_LBUTTONDBLCLK
  [void][TwCool]::PostMessageW($chip[0],0x202,[IntPtr]::Zero,$lp)
  $sw = [Diagnostics.Stopwatch]::StartNew(); $begun = $false
  while ($sw.Elapsed.TotalMinutes -lt 5) {
    $dup = Get-CoolDialog '같은 이름을 가진 파일이*'
    if ($dup) {
      Invoke-CoolButton $dup 3379   # 받기취소 (다시받기 11102 는 덮어쓸 수 있어 누르지 않음)
      throw '저장 폴더에 같은 이름의 파일이 있어서 덮어쓰지 않고 멈췄어요. 쿨메신저에서 직접 받아 주세요.'
    }
    $busy = [bool](Get-CoolDialog '파일 다운로드 중*'); if ($busy) { $begun = $true }
    foreach ($t in $targets) {
      if (-not (Test-Path -LiteralPath $t)) { continue }
      $begun = $true
      $len = (Get-Item -LiteralPath $t).Length
      if (-not $busy -and $len -gt 0 -and (-not $size -or $len -eq $size)) {
        # 크기를 먼저 잡아 두고 내용을 채우는 중일 수 있어, 잠깐 뒤에도 받기 창이 없을 때만 끝난 것으로 봄
        Start-Sleep -Milliseconds 500
        if (-not (Get-CoolDialog '파일 다운로드 중*') -and (Test-Path -LiteralPath $t) -and (Get-Item -LiteralPath $t).Length -eq $len) { Done @{ ok = $true; path = $t } }
      }
    }
    if (-not $begun -and $sw.ElapsedMilliseconds -gt 15000) { throw '쿨메신저가 파일 받기를 시작하지 않았어요. 쿨메신저에서 직접 받아 주세요.' }
    Start-Sleep -Milliseconds 100
  }
  throw '파일이 커서 아직 받는 중일 수 있어요. 쿨메신저 받기 창을 확인해 주세요.'
}

# ---------- 회신 (3314) → 답장창 ----------
$before = @(Get-CoolReply | ForEach-Object { $_.ToInt64() })
if (-not [TwCool]::RowDesc($list,$row).Contains($req.recvAt)) { throw '그 사이 쿨메신저 목록이 바뀌어 멈췄어요. 다시 해 주세요.' }   # 새 쪽지로 행이 밀렸을 때 다른 쪽지를 열지 않게
Invoke-CoolButton $m 3314
$w = Wait-Cool { Get-CoolReply | Where-Object { $before -notcontains $_.ToInt64() } | Select-Object -First 1 }
if (-not $w) { throw '쿨메신저 답장창이 열리지 않았어요.' }
$body = Wait-Cool { [TwCool]::Kids($w) | Where-Object { [TwCool]::Cls($_) -eq 'Chrome_RenderWidgetHostHWND' } | Select-Object -First 1 }
Start-Sleep -Milliseconds 500

# ---------- 본문 붙여 넣기 (클립보드는 저장했다가 되돌림) ----------
function Leave-Text([string]$why) {
  # 붙여 넣지 못하면 글을 클립보드에 남겨 둠: 선생님이 본문에 Ctrl+V
  try { [System.Windows.Forms.Clipboard]::SetText($req.text) } catch {}
  [void][TwCool]::Front($w)
  Done @{ ok = $true; pasted = $false; why = $why }
}
if (-not $body) { Leave-Text '본문 칸을 찾지 못함' }
[void][TwCool]::SetProcessDPIAware()
# 위젯 단추를 막 누른 참이라 손이 멈출 때까지 잠깐 기다림 (사용 중이면 붙여 넣지 않음)
# 바로 보내기는 창을 볼 필요가 없으니 더 오래 기다려 줌
$idleWait = 3000; if ($req.send) { $idleWait = 20000 }
[void](Wait-Cool { [TwCool]::IdleMs() -ge 500 } $idleWait)
if ([TwCool]::IdleMs() -lt 500) { Leave-Text '마우스·키보드 사용 중' }
$r = New-Object TwCool+RECT; [void][TwCool]::GetWindowRect($body,[ref]$r); $x = $r.L + 40; $y = $r.T + 15
if (-not [TwCool]::Front($w)) { Leave-Text '답장창을 앞으로 못 가져옴' }
if (-not (Wait-Cool { [TwCool]::RootAt($x,$y) -eq $w } 1500)) { Leave-Text '본문 칸이 가려짐' }
$old = New-Object System.Windows.Forms.DataObject; $src = [System.Windows.Forms.Clipboard]::GetDataObject(); $saved = 0; $lost = 0
if ($src) { foreach ($f in $src.GetFormats($false)) { try { $d = $src.GetData($f,$false); if ($null -ne $d) { $old.SetData($f,$false,$d); $saved++ } else { $lost++ } } catch { $lost++ } } }
if ($saved -eq 0 -and $lost -gt 0) { Leave-Text '클립보드를 저장하지 못함' }
$pt = New-Object TwCool+PT; [void][TwCool]::GetCursorPos([ref]$pt)
$pasted = $false; $sent = $null; $why = ''
# 보내기 전 확인: 받는 사람이 그 쪽지를 보낸 사람 한 명뿐이고, 본문이 쓴 글로 시작해야 함. 하나라도 어긋나면 누르지 않고 답장창을 남겨 둠
function Test-Recipient {
  $box = Get-CoolChild $w 8009
  if (-not $box) { return '받는 사람 칸을 찾지 못함' }
  $to = [TwCool]::EditText($box).Trim()
  $name = [string]$req.sender; $id = [string]$req.senderId
  if (-not $name -or -not $to.Contains($name)) { return "받는 사람이 '$to'(으)로 보임" }
  $rest = $to.Remove($to.IndexOf($name), $name.Length)
  if ($id -and $rest.Contains($id)) { $rest = $rest.Remove($rest.IndexOf($id), $id.Length) }
  if (($rest -replace '[\s()\[\]<>;,/]','') -ne '') { return "받는 사람이 '$to'(으)로 보임" }
}
function Test-Body {
  [System.Windows.Forms.Clipboard]::Clear()
  if ([TwCool]::GetForegroundWindow() -ne $w) { return $false }
  [TwCool]::Ctrl(0x41); Start-Sleep -Milliseconds 150
  [TwCool]::Ctrl(0x43)
  $got = Wait-Cool { try { [System.Windows.Forms.Clipboard]::GetText() } catch { '' } } 2000
  $want = & $norm $req.text
  $got -and $want -and (& $norm $got).StartsWith($want, [StringComparison]::Ordinal)
}
try {
  [System.Windows.Forms.Clipboard]::SetText($req.text)
  [TwCool]::Click($x,$y); Start-Sleep -Milliseconds 250
  if ([TwCool]::GetForegroundWindow() -eq $w) { [TwCool]::Ctrl(0x56); Start-Sleep -Milliseconds 700; $pasted = $true }
  if ($pasted -and $req.send) {
    $why = Test-Recipient
    if (-not $why -and -not (Test-Body)) { $why = '본문이 쓴 글과 같은지 확인되지 않음' }
    if (-not $why) {
      $script:okToSend = $true
      Invoke-CoolButton $w 3249
      $script:okToSend = $false
      $sent = 'unknown'   # 누른 뒤에는 '안 보냄'이라고 하지 않음 (두 번 보내는 걸 막으려고)
      if (Wait-Cool { -not [TwCool]::IsWindow($w) -or -not [TwCool]::IsWindowVisible($w) } 10000) { $sent = $true }
    }
  }
} finally {
  if ($pasted) { if ($saved -gt 0) { [System.Windows.Forms.Clipboard]::SetDataObject($old,$true) } else { [System.Windows.Forms.Clipboard]::Clear() } }
  [void][TwCool]::SetCursorPos($pt.X,$pt.Y)
}
if (-not $pasted) { Leave-Text '포커스를 잃음' }
if ($sent) { Done @{ ok = $true; pasted = $true; sent = $sent } }
Done @{ ok = $true; pasted = $true; why = [string]$why }
