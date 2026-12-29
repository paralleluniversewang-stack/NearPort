using System.Reflection;
using System.Net;
using System.Text.Json;

// Read the same release assembly that audit.cjs matched to the final ZIP.
// No GUI, listener, network lookup or access to a real Windows user profile.
if(args.Length!=2 || !File.Exists(args[0]) || !Directory.Exists(args[1]))throw new ArgumentException();
var app=Assembly.Load(File.ReadAllBytes(args[0]));
var root=Directory.CreateDirectory(Path.Combine(args[1],"Profiles-"+Guid.NewGuid().ToString("N"))).FullName;
const BindingFlags all=BindingFlags.Static|BindingFlags.Instance|BindingFlags.Public|BindingFlags.NonPublic;
Type Model(string name)=>app.GetType("NearPort."+name,true)!;
object Create(string name, params object[] a)=>Activator.CreateInstance(Model(name),all,null,a,null)!;
object Call(object owner,string name,params object?[] a){
    var type=owner as Type ?? owner.GetType();
    return type.GetMethod(name,all)!.Invoke(owner is Type ? null : owner,a)!;
}
var checks=0;
void Confirm(bool ok,string label){
    if(!ok)throw new InvalidOperationException("Validation failed at "+label);
    checks++;
}
void ExpectRejected(Action act,string label){
    try{act();}catch(TargetInvocationException ex)when(ex.InnerException is InvalidDataException){checks++;return;}
    throw new Exception("Expected input validation at "+label);
}
JsonElement View(object station)=>JsonSerializer.SerializeToElement(Call(station,"State"));
string Folder(string name)=>Directory.CreateDirectory(Path.Combine(root,name)).FullName;
var store=Model("AppStorage");
var alice=Folder("A · 用户甲");var bob=Folder("B · 用户乙");
var dir1=Folder("A · 用户甲/下载");var dir2=Folder("B · 用户乙/Downloads");
string Inbox(string dir,string fallback)=>(string)Call(store,"DownloadsInbox",dir,fallback);
var boxA=Inbox(dir1,Path.Combine(alice,"收件箱"));
var boxB=Inbox(dir2,Path.Combine(bob,"收件箱"));
Confirm(boxA==Path.Combine(dir1,"近岸收件箱"),"localized downloads path");
Confirm(boxB==Path.Combine(dir2,"近岸收件箱"),"second user downloads path");
Confirm(!Directory.Exists(boxA)&&!Directory.Exists(boxB),"no creation until use");
var fallback=Path.Combine(alice,"收件箱");
Confirm(Inbox(Path.Combine(alice,"不存在"),fallback)==fallback,"missing download directory");
var occupied=Folder("重名下载目录");
var conflict=Path.Combine(occupied,"近岸收件箱");
File.WriteAllText(conflict,"已有文件");
Confirm(Inbox(occupied,fallback)==fallback&&File.ReadAllText(conflict)=="已有文件","file in place of directory");
var sample=Path.Combine(alice,"新的旅行计划 🐚.txt");
File.WriteAllText(sample,"只属于测试用户甲");
File.WriteAllText(Path.Combine(bob,"本机入口.json"),JsonSerializer.Serialize(new[]{sample}));
var stationA=Create("Station",alice,boxA);
var state=View(stationA);
Confirm(state.GetProperty("places").GetArrayLength()==0&&state.GetProperty("inbox").GetArrayLength()==0,"blank first run");
var item=Call(Model("Parcel"),"From",sample);
var buffer=Array.CreateInstance(item.GetType(),1);buffer.SetValue(item,0);
Call(stationA,"Enqueue",buffer,null);
var id=View(stationA).GetProperty("draft")[0].GetProperty("id").GetString()!;
Call(stationA,"Pin",id,false);
Call(store,"DataDirectory",boxA);
File.WriteAllText(Path.Combine(boxA,"回信.txt"),"甲的收件箱");
var reopened=Create("Station",alice,boxA);
var a=View(reopened);
Confirm(a.GetProperty("places").GetArrayLength()==1&&a.GetProperty("places")[0].GetProperty("path").GetString()==sample,"local pin persists");
Confirm(a.GetProperty("inbox").GetArrayLength()==1&&a.GetProperty("inbox")[0].GetProperty("name").GetString()=="回信.txt","inbox reloaded");
Confirm(a.GetProperty("draft").GetArrayLength()==0&&a.GetProperty("link").ValueKind==JsonValueKind.Null,"transient state cleared");
var b=View(Create("Station",bob,boxB));
Confirm(b.GetProperty("places").GetArrayLength()==0&&b.GetProperty("inbox").GetArrayLength()==0,"profile isolation");
Confirm(!b.GetRawText().Contains("用户甲")&&!b.GetRawText().Contains("旅行计划"),"no other profile details");
Call(reopened,"Pin",a.GetProperty("places")[0].GetProperty("id").GetString(),true);
Confirm(View(Create("Station",alice,boxA)).GetProperty("places").GetArrayLength()==0&&File.ReadAllText(sample)=="只属于测试用户甲","unpin leaves original intact");
Console.WriteLine("PASS  Two synthetic profiles, pin/reopen, inbox, fallback, same-name existing file");

var limits=0;
void Offer(params long[] sizes){
    var spec=JsonSerializer.SerializeToElement(new {list=sizes.Select((l,i)=>new{name="图 "+i+".png",size=l}).ToArray()});
    Create("Offer",spec);
    limits++;
}
const long cap=4L*1024*1024*1024;
Offer(cap,cap);Offer(Enumerable.Repeat(0L,100).ToArray());
Confirm(limits==2,"accept size and count limits");
ExpectRejected(()=>Offer(cap+1),"single file cap");
ExpectRejected(()=>Offer(cap,cap,1),"batch cap");
ExpectRejected(()=>Offer(Enumerable.Repeat(0L,101).ToArray()),"batch count");
ExpectRejected(()=>Offer(-1),"negative length");
ExpectRejected(()=>Offer(),"missing files");
Console.WriteLine("PASS  File count and byte thresholds (metadata only)");
var adapter=Create("Adapter","mock","synthetic",IPAddress.Parse("192.168.21.5"),IPAddress.Parse("255.255.255.0"),true,true,false);
bool SameNetwork(string ip)=>(bool)Call(adapter,"Allows",IPAddress.Parse(ip));
Confirm(SameNetwork("192.168.21.11"),"same private subnet");
Confirm(!SameNetwork("192.168.22.11"),"different private subnet");
Confirm(!SameNetwork("203.0.113.21"),"outside private network");
Confirm(!SameNetwork("::1"),"wrong address family");
Console.WriteLine($"PASS  Synthetic subnet decisions, no sockets. {checks} production checks passed.");
