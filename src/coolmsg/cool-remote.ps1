# 쿨메신저 창을 대신 눌러 쪽지 열기(읽음)·답장창에 글 넣기·첨부파일 받기 — coolmsg/remote.js 가 부름
# 쿨메신저 5.73.80.2 에서 확인한 창 구조 (2026-12-21, 선생님 PC):
#   메인 창 '#32770' 제목 'COOLMESSENGER', 메시지 관리함 단추 3016
#   메시지 관리함 '#32770' 제목 '메시지 관리함' 또는 'N개의 안읽은 메시지', 쪽지 목록 SysListView32 3195,
#     행의 MSAA 설명(accDescription)에 받은 시각이 들어 있음, 열린 쪽지 제목 Edit 4362, 회신 단추 3314,
#     받은 쪽지함 전체로 바꾸기 4338→4337, 잠기면 '잠금풀기' 창
#   관리함이 닫혀 있다가 열리면 맨 위 안 읽은 쪽지를 저절로 엶(읽음 처리). 위젯은 읽음을 따로 기억하므로(seen.js) 그대로 엶
#   답장창 '#32770' 제목 '메시지 전송', 본문은 내장 브라우저(Chrome_RenderWidgetHostHWND), 보내기 3249(send 가 참일 때만, 받는 사람·본문을 확인한 뒤 한 번 누름)
#   첨부 칸(2026-12-22 확인): 관리함 안 #32770 바로 아래 'Afx:…' 칸, 글자 '이름 (12 KB)'. 두 번 누름 신호로 받기 시작(한 번은 반응 없음)
#     받기 창 제목 '파일 다운로드 중'→'파일 다운로드 완료'(저절로 닫힘), 같은 이름이 있으면 '같은 이름을 가진 파일이 이미…' 창(3379 받기취소)
#   새 쪽지(2026-12-30 확인): 메인 창 조직도 SysTreeView32 3013 에서 확인란을 켜고 오른쪽 단추 신호 → 'CMenuEx' 창의 '메시지 보내기(M)'
#     받는 사람·붙인 파일은 한 개마다 'Afx…' 칸 하나와 삭제 단추 8010, 칸 글자는 '12) 부서(이름)' 또는 '파일 (12 KB)'. 파일첨부 1449 → 표준 '열기' 창
#     메뉴를 닫을 때는 Esc 신호만 씀(IDCANCEL 로 닫으면 그 뒤로 메뉴가 뜨지 않음)
# 인자: base64(UTF-8 JSON) { action:'read'|'reply'|'download'|'compose', compose 는 to:[{ name, dept, no, dup }], title, text, files:[{ path, name }], send
#   나머지는 recvAt:'YYYY/MM/DD hh:mm:ss', title, text, file, size, fileCount, alsoDirs, send, sender, senderId }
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
if ($req.action -ne 'compose' -and -not $req.recvAt) { throw '쪽지 받은 시각을 몰라서 쿨메신저에서 찾을 수 없어요.' }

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
  // ---- 조직도 (32비트 프로그램의 SysTreeView32) ----
  [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint a,bool i,uint pid);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  [DllImport("kernel32.dll")] static extern IntPtr VirtualAllocEx(IntPtr p,IntPtr a,UIntPtr n,uint t,uint f);
  [DllImport("kernel32.dll")] static extern bool VirtualFreeEx(IntPtr p,IntPtr a,UIntPtr n,uint t);
  [DllImport("kernel32.dll")] static extern bool WriteProcessMemory(IntPtr p,IntPtr a,byte[] b,UIntPtr n,out UIntPtr w);
  [DllImport("user32.dll",CharSet=CharSet.Unicode,EntryPoint="SendMessageTimeoutW")] static extern IntPtr SMTT(IntPtr h,uint m,IntPtr w,string l,uint f,uint t,out IntPtr r);
  public class Item { public long H; public int Acc; public string Name; public int State { get { return Q(Tree,0x1127,H,0xF000) & 0xF000; } } public IntPtr Tree; }
  static long QL(IntPtr h,uint m,long w,long l){ IntPtr r; SMT(h,m,(IntPtr)w,(IntPtr)l,2,2000,out r); return r.ToInt64() & 0xFFFFFFFFL; }
  public static List<Item> Items(IntPtr tree){
    var o=new List<Item>(); var acc=Acc(tree); if(acc==null) return o;
    var st=new Stack<long>(); st.Push(QL(tree,0x110A,0,0));   // TVM_GETNEXTITEM: 0 맨 위, 1 다음, 4 아래
    while(st.Count>0 && o.Count<5000){
      long h=st.Pop(); if(h==0) continue;
      var it=new Item(); it.H=h; it.Tree=tree; it.Acc=(int)QL(tree,0x112B,h,0);   // TVM_MAPHTREEITEMTOACCID
      try{ it.Name=acc.get_accName(it.Acc)??""; }catch{ it.Name=""; }
      o.Add(it); st.Push(QL(tree,0x110A,1,h)); st.Push(QL(tree,0x110A,4,h));
    }
    return o;
  }
  // 확인란 켜고 끄기 (TVM_SETITEMW). TVITEM 을 쿨메신저 메모리에 잠깐 씀
  public static bool Check(IntPtr tree,long item,bool on){
    uint pid; GetWindowThreadProcessId(tree,out pid); var p=OpenProcess(0x38,false,pid); if(p==IntPtr.Zero) return false;
    var mem=VirtualAllocEx(p,IntPtr.Zero,(UIntPtr)40,0x3000,4);
    try{
      if(mem==IntPtr.Zero) return false;
      var b=new byte[40]; BitConverter.GetBytes(0x18).CopyTo(b,0); BitConverter.GetBytes((uint)item).CopyTo(b,4); BitConverter.GetBytes(on?0x3000:0x1000).CopyTo(b,8); BitConverter.GetBytes(0xF000).CopyTo(b,12);
      UIntPtr n; if(!WriteProcessMemory(p,mem,b,(UIntPtr)40,out n)) return false;
      IntPtr r; bool done=SMT(tree,0x113F,IntPtr.Zero,mem,2,2000,out r)!=IntPtr.Zero;
      if(!done) mem=IntPtr.Zero;   // 늦게라도 읽을 수 있어 지우지 않음
      return done && r!=IntPtr.Zero;
    } finally { if(mem!=IntPtr.Zero) VirtualFreeEx(p,mem,UIntPtr.Zero,0x8000); CloseHandle(p); }
  }
  public static bool RightClick(Item it){
    Q(it.Tree,0x1114,0,it.H);   // TVM_ENSUREVISIBLE
    int l,t,w,hh; Acc(it.Tree).accLocation(out l,out t,out w,out hh,it.Acc); if(hh<=0) return false;
    var p=new PT(); p.X=l+Math.Min(w/2,20); p.Y=t+hh/2; ScreenToClient(it.Tree,ref p); if(p.X<0||p.Y<0) return false;
    var lp=(IntPtr)((p.Y<<16)|(p.X&0xFFFF)); PostMessageW(it.Tree,0x204,(IntPtr)2,lp); PostMessageW(it.Tree,0x205,IntPtr.Zero,lp); return true;
  }
  public static void Tap(IntPtr h,int x,int y){ var lp=(IntPtr)((y<<16)|x); PostMessageW(h,0x201,(IntPtr)1,lp); PostMessageW(h,0x202,IntPtr.Zero,lp); }
  public static bool SetText(IntPtr h,string s){ IntPtr r; return SMTT(h,0x0C,IntPtr.Zero,s,2,3000,out r)!=IntPtr.Zero; }
  public static void Type(IntPtr h,string s){ int n=0; foreach(char c in s){ PostMessageW(h,0x102,(IntPtr)c,(IntPtr)1); if(++n%50==0) System.Threading.Thread.Sleep(15); } }
  public static uint LastInput(){ var l=new LII(); l.cb=8; GetLastInputInfo(ref l); return l.t; }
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

# ---------- 새 쪽지 ----------
# 마우스를 움직이지 않고 창에 신호만 보냄. 받는 사람이 고른 사람들과 똑같을 때만 글을 넣고, 보내기는 send 일 때만 한 번 누름
if ($req.action -eq 'compose') {
  function Press([IntPtr]$W,[int]$Id){
    if ($Id -eq 3249 -and -not $script:okToSend) { throw '확인하지 않은 쪽지는 보내지 않아요.' }
    $b = Get-CoolChild $W $Id; if (-not $b) { throw "쿨메신저 새 쪽지 창의 단추($Id)를 찾지 못했어요. 쿨메신저가 업데이트됐을 수 있어요." }
    [void][TwCool]::PostMessageW($b,0xF5,[IntPtr]::Zero,[IntPtr]::Zero)   # BM_CLICK
  }
  function Get-Tops([string]$Title){ [TwCool]::Top($cp) | Where-Object { [TwCool]::IsWindowVisible($_) -and [TwCool]::Cls($_) -eq '#32770' -and [TwCool]::Txt($_) -eq $Title } }
  # 이름이 맞는지: '이름', '12) 부서(이름)', '이름(…)' 모양. 넓게 고르고 아래에서 다시 확인
  function Test-Name([string]$Label,[string]$Name){ $l = & $norm $Label; $n = & $norm $Name; ($l -replace '^\d+\)','') -eq $n -or $l.EndsWith("($n)") -or $l.StartsWith("$n(") }
  $people = @($req.to); if ($people.Count -eq 0) { throw '받는 사람이 없어요.' }
  $main = Get-CoolMain; if (-not $main) { throw '쿨메신저 메인 창을 찾지 못했어요. 쿨메신저에 로그인돼 있는지 확인해 주세요.' }
  $tree = Get-CoolChild $main 3013; if (-not $tree) { throw '쿨메신저 조직도를 찾지 못했어요.' }
  $items = [TwCool]::Items($tree); Note "tree items=$($items.Count)"
  if ($items.Count -eq 0) { throw '쿨메신저 조직도가 비어 있어요. 쿨메신저에서 조직도를 한 번 열어 주세요.' }
  if (@($items | Where-Object { $_.State -gt 0x1000 }).Count) { throw '쿨메신저 조직도에 이미 켜진 확인란이 있어요. 다른 분께 가지 않게 멈췄어요. 확인란을 끄고 다시 해 주세요.' }
  $picked = @()
  foreach ($p in $people) {
    $c = @($items | Where-Object { Test-Name $_.Name $p.name })
    if ($c.Count -gt 1 -and $p.dept) { $d = & $norm $p.dept; $by = @($c | Where-Object { (& $norm $_.Name).Contains($d) }); if ($by.Count) { $c = $by } }
    if ($c.Count -eq 0) { throw "쿨메신저 조직도에서 $($p.name) 선생님을 찾지 못했어요." }
    if (@($c | ForEach-Object { & $norm $_.Name } | Select-Object -Unique).Count -gt 1) { throw "조직도에 $($p.name) 선생님이 여러 분이라 누구인지 몰라 멈췄어요." }
    $picked += $c[0]   # 한 사람이 여러 부서에 있으면 그중 하나
  }
  $before = @(Get-CoolReply | ForEach-Object { $_.ToInt64() })
  $front = [TwCool]::GetForegroundWindow(); $w = $null
  try {
    foreach ($i in $picked) { if (-not [TwCool]::Check($tree,$i.H,$true)) { throw '조직도에서 받는 사람을 고르지 못했어요.' } }
    if (Get-Tops 'CMenuEx') { throw '쿨메신저 메뉴가 열려 있어서 멈췄어요. 닫고 다시 해 주세요.' }
    if (-not [TwCool]::RightClick($picked[0])) { throw '조직도에서 받는 사람을 누르지 못했어요.' }
    $menu = Wait-Cool { Get-Tops 'CMenuEx' | Select-Object -First 1 } 3000
    if (-not $menu) { throw '쿨메신저 메뉴가 열리지 않았어요. 쿨메신저를 껐다 켠 뒤 다시 해 주세요.' }
    $cmd = Wait-Cool { [TwCool]::Kids($menu) | Where-Object { (& $norm ([TwCool]::Txt($_))) -eq '메시지보내기(M)' } | Select-Object -First 1 } 1500
    if ($cmd) { [TwCool]::Tap($cmd,10,8) } else { [void][TwCool]::PostMessageW($menu,0x100,[IntPtr]0x1B,[IntPtr]::Zero); throw "쿨메신저 메뉴에서 '메시지 보내기'를 찾지 못했어요." }
    $w = Wait-Cool { Get-CoolReply | Where-Object { $before -notcontains $_.ToInt64() } | Select-Object -First 1 }
    if (-not $w) {
      if ([TwCool]::IsWindow($menu) -and [TwCool]::IsWindowVisible($menu)) { [void][TwCool]::PostMessageW($menu,0x100,[IntPtr]0x1B,[IntPtr]::Zero) }
      throw '쿨메신저 새 쪽지 창이 열리지 않았어요.'
    }
  } finally {
    foreach ($i in $picked) { [void][TwCool]::Check($tree,$i.H,$false) }   # 켠 확인란은 늘 되돌림
  }
  Note 'window'
  $isFile = '\([\d.,]+ ?([KMG]?B|Bytes?)\)$'
  function Get-Chips { @([TwCool]::Kids($w) | Where-Object { [TwCool]::GetDlgCtrlID($_) -eq 8010 } | ForEach-Object { [TwCool]::Txt([TwCool]::GetParent($_)).Trim() } | Where-Object { $_ }) }
  function Get-To { @(Get-Chips | Where-Object { $_ -notmatch $isFile }) }
  function Get-Attached { @(Get-Chips | Where-Object { $_ -match $isFile }) }
  # 받는 사람 칸이 고른 사람들과 똑같은지. 같은 이름이 있는 사람(dup)은 번호와 부서까지 같아야 함
  function Test-To {
    $left = @(Get-To); if ($left.Count -ne $people.Count) { return $false }
    foreach ($p in $people) {
      $no = ''; if ($p.no) { $no = "$($p.no))" }
      $full = & $norm "$no$($p.dept)($($p.name))"
      $hit = @($left | Where-Object { if ($p.dup) { (& $norm $_) -eq $full } else { Test-Name $_ $p.name } })
      if ($hit.Count -ne 1) { return $false }
      $left = @($left | Where-Object { $_ -ne $hit[0] })
    }
    $left.Count -eq 0
  }
  if (-not (Wait-Cool { Test-To } 3000)) {
    Note "to=$(@(Get-To).Count) want=$($people.Count)"
    Press $w 1440   # 아직 아무것도 쓰지 않은 창이라 묻지 않고 닫힘
    throw '쿨메신저에 들어간 받는 사람이 고른 분들과 달라서 창을 닫고 멈췄어요.'
  }
  # 여기서부터 멈추면 창을 남겨 두고, 보내지 않았다고 알림
  function Stop-Here([string]$why){ Note 'stop'; Done @{ ok = $true; pasted = $true; why = $why } }
  $body = Wait-Cool { [TwCool]::Kids($w) | Where-Object { [TwCool]::Cls($_) -eq 'Chrome_RenderWidgetHostHWND' } | Select-Object -First 1 }
  if (-not $body) { Done @{ ok = $true; pasted = $false; why = '글 쓰는 칸을 찾지 못함' } }
  Start-Sleep -Milliseconds 500
  if ($req.title) { $t = Get-CoolChild $w 4362; if (-not $t -or -not [TwCool]::SetText($t,[string]$req.title)) { Stop-Here '제목을 넣지 못함' } }
  foreach ($f in @($req.files)) {
    if (-not $f) { continue }
    $had = @(Get-Attached).Count; $old = @(Get-Tops '열기' | ForEach-Object { $_.ToInt64() })
    Press $w 1449
    $dlg = Wait-Cool { Get-Tops '열기' | Where-Object { $old -notcontains $_.ToInt64() } | Select-Object -First 1 }
    if (-not $dlg) { Stop-Here '파일 고르는 창이 열리지 않음' }
    $box = Wait-Cool { [TwCool]::Kids($dlg) | Where-Object { [TwCool]::GetDlgCtrlID($_) -eq 1148 -and [TwCool]::Cls($_) -eq 'Edit' } | Select-Object -First 1 } 3000
    if ($box -and [TwCool]::SetText($box,[string]$f.path) -and [TwCool]::EditText($box) -eq [string]$f.path) { Start-Sleep -Milliseconds 200; Press $dlg 1 }
    if (-not (Wait-Cool { @(Get-Attached).Count -eq $had + 1 } 15000)) {
      if ([TwCool]::IsWindow($dlg)) { Press $dlg 2 }
      Stop-Here '파일을 붙이지 못함'
    }
    Note 'file'
  }
  # 글: 본문은 내장 브라우저라 한 글자씩 신호로 넣음. 쓰던 창을 앞에 두어 선생님이 치는 글자가 섞이지 않게 함
  if ($front -ne [IntPtr]::Zero -and [TwCool]::GetForegroundWindow() -eq $w) { [void][TwCool]::Front($front) }
  $input0 = [TwCool]::LastInput()
  [TwCool]::Tap($body,40,15); Start-Sleep -Milliseconds 300
  $text = ([string]$req.text) -replace "`r`n?|`n","`r" -replace "`t",' '
  [TwCool]::Type($body,$text); Start-Sleep -Milliseconds (500 + [Math]::Min(3000,$text.Length))
  Note 'typed'
  if (-not $req.send) { [void][TwCool]::Front($w); Done @{ ok = $true; pasted = $true } }
  if ([TwCool]::GetForegroundWindow() -eq $w -and [TwCool]::LastInput() -ne $input0) { Stop-Here '넣는 동안 키보드나 마우스를 쓰셔서 글이 섞였을 수 있음' }
  if (-not (Test-To)) { Stop-Here '받는 사람이 바뀐 것으로 보임' }
  $script:okToSend = $true; Press $w 3249; $script:okToSend = $false
  $sent = 'unknown'   # 누른 뒤에는 '안 보냄'이라고 하지 않음
  $wait = 10000; if (@($req.files).Count) { $wait = 60000 }
  if (Wait-Cool { -not [TwCool]::IsWindow($w) -or -not [TwCool]::IsWindowVisible($w) } $wait) { $sent = $true }
  Done @{ ok = $true; pasted = $true; sent = $sent }
}

# ---------- 메시지 관리함 열기 ----------
# 관리함을 새로 열면 쿨메신저가 맨 위(가장 최근) 안 읽은 쪽지를 저절로 열어 버림
# 위젯의 읽음 표시는 따로라서(seen.js) 막지 않음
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
else { $m = Open-Manager }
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
  # 관리함은 닫지 않고 둠: 다음 조작이 빠르게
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
