#if QA
using System.Text;
using System.Text.Json;
using Microsoft.Web.WebView2.Core;

namespace NearPort;

internal sealed partial class Desk
{
    static string QaHome=>Environment.GetEnvironmentVariable("NEARPORT_TEST_FOLDER")??throw new InvalidOperationException("Test folder missing");
    static string PathFor(string name)=>Path.Combine(QaHome,name);
    static async Task Report(string label,object data){
        string dest=PathFor(label+".json");
        await File.WriteAllTextAsync(dest+".partial",JsonSerializer.Serialize(data,HubUtil.Json));
        File.Move(dest+".partial",dest,true);
    }
    void Fail(string msg){
        try{File.WriteAllText(PathFor("fail.txt"),msg);}catch{}
        okClose=true;Close();
    }
    static async Task<JsonElement> Value(CoreWebView2 v,string script){
        var answer=await v.ExecuteScriptAsync(script);
        return JsonSerializer.Deserialize<JsonElement>(answer);
    }
    async Task Ready(bool mobile=false){
        for(int n=0;n<260;n++){
            var v=mobile?trial?.Client:core;
            if(v!=null && (await v.ExecuteScriptAsync(mobile?"typeof stateMode!=='undefined' && stateMode==='paired'":
             "typeof state!=='undefined' && !!state && document.getElementById('loading').hidden"))=="true")return;
            await Task.Delay(60);
        }
        throw new InvalidOperationException("Ready timeout. "+(mobile?"Trial":"Desk")+" "+(await core!.ExecuteScriptAsync("document.body?.innerText?.slice(0,260)")));
    }
    async Task<object> Command(JsonElement p){
        string op=p.Str("op");
        bool mobile=p.Flag("mobile");
        if(mobile)await Ready(true);
        var renderer=(mobile?trial?.Client:core)!;
        if(op=="shot"){
            string name=p.Str("name");
            if(name.Length==0||!name.All(c=>char.IsAsciiLetterOrDigit(c)||c=='-'))throw new InvalidOperationException("Invalid name");
            await Task.Delay(215);
            string folder=PathFor("screens");
            Directory.CreateDirectory(folder);
            await using var f=File.Create(Path.Combine(folder,name+".png"));
            await renderer.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,f);
            return f.Length;
        }
        if(op=="size"){
            var ratio=DeviceDpi/96d;
            ClientSize=new Size((int)(p.Num("width",1210)*ratio),(int)(p.Num("height",751)*ratio));
            await Task.Delay(250);
            return await Metrics(renderer);
        }
        if(op=="metrics")return await Metrics(renderer);
        if(op=="state")return station.State();
        if(op=="native-drop"){
            // Exercise WebView2's real File -> CoreWebView2File bridge. The file input and
            // both on-disk fixtures belong exclusively to this isolated test instance.
            string[] paths=[PathFor("拖放 A.txt"),PathFor("拖放 B.txt")];
            foreach(var path in paths)File.WriteAllText(path,"本机拖放验证");
            await renderer.ExecuteScriptAsync("(()=>{const x=document.createElement('input');x.id='qa-input';x.type='file';x.multiple=true;x.hidden=true;document.body.append(x)})()");
            var doc=JsonSerializer.Deserialize<JsonElement>(await renderer.CallDevToolsProtocolMethodAsync("DOM.getDocument","{}"));
            int root=doc.GetProperty("root").GetProperty("nodeId").GetInt32();
            string q=JsonSerializer.Serialize(new{nodeId=root,selector="#qa-input"});
            var field=JsonSerializer.Deserialize<JsonElement>(await renderer.CallDevToolsProtocolMethodAsync("DOM.querySelector",q));
            int id=field.GetProperty("nodeId").GetInt32();
            await renderer.CallDevToolsProtocolMethodAsync("DOM.setFileInputFiles",JsonSerializer.Serialize(new{nodeId=id,files=paths}));
            return await Value(renderer,@"(()=>{
              const x=document.getElementById('qa-input'),dt=new DataTransfer();
              for(const f of x.files)dt.items.add(f);
              const target=document.querySelector('.target');
              target.dispatchEvent(new DragEvent('dragenter',{bubbles:true,cancelable:true,dataTransfer:dt}));
              target.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:dt}));
              x.remove();return dt.files.length;
            })()");
        }
        if(op=="drop"){
            var files=p.GetProperty("files").EnumerateArray().Select(e=>e.GetString()!).ToArray();
            var result=await Dispatch(p,"drop",files);
            Write(new{state=station.State()});
            await core!.ExecuteScriptAsync("showTab('draft')");
            return result;
        }
        if(op=="archive"){await station.Archive(PathFor("local.zip"));return true;}
        if(op=="trial-end"){trial?.Close();return true;}
        if(op=="expire"){station.TestClock(p.Str("what"));await station.CheckClock();return true;}
        if(op=="test-adapters"){return Adapter.Discover().Select(x=>new{x.Wifi,x.Gateway}).ToArray();}
        if(op=="networkless"){
            return await Value(core!,"(()=>{networks=[];network='';render();return !document.querySelector('#network')?.value || document.querySelector('#network').disabled})()");
        }
        if(op=="receiver-address"){
            var val=JsonSerializer.Serialize(p.Str("text"));
            return await Value(renderer,"(()=>{const x=document.querySelector('#trusted-url');if(!x)return false;x.closest('details').open=true;x.value="+val+";x.dispatchEvent(new Event('input',{bubbles:true}));return true})()");
        }
        if(op=="input"){
            var val=JsonSerializer.Serialize(p.Str("text"));
            return await Value(renderer,"(()=>{const x=document.querySelector('#words');if(!x)return false;x.value="+val+";x.dispatchEvent(new Event('input',{bubbles:true}));return true})()");
        }
        if(op=="click"){
            var a=p.Str("action");var key=p.Str("key");
            if(new[]{"files","folder","zip","paste","inbox","copyitem","address","locate","locate-pin","locate-receipt","filepick","photos","receiver","invitation"}.Contains(a))
                throw new InvalidOperationException("Unattended test cannot access dialogs, shell or clipboard.");
            string script="(()=>{let a="+JsonSerializer.Serialize(a)+",k="+JsonSerializer.Serialize(key)+
                ";let b=Array.from(document.querySelectorAll('button[data-act]')).find(e=>e.dataset.act===a&&(!k||e.dataset.key===k)&&!e.disabled&&e.offsetWidth>0&&e.offsetHeight>0);if(!b)return false;b.click();return true;})()";
            var result=await Value(renderer,script);
            await Task.Delay(85);
            return result;
        }
        if(op=="ping")return true;
        throw new InvalidOperationException("Unknown probe command");
    }
    async Task<JsonElement> Metrics(CoreWebView2 v)=>await Value(v,@"(()=>{
        const box=e=>[e.id||e.className,Math.round(e.getBoundingClientRect().top),Math.round(e.getBoundingClientRect().bottom)];
        return {width:innerWidth,height:innerHeight,dpr:devicePixelRatio,w:document.documentElement.scrollWidth,h:document.documentElement.scrollHeight,
           lang:document.documentElement.lang, labels:document.body.innerText.slice(0,2400),
           title:document.title,tab:typeof tab==='string'?tab:'',modal:typeof modal==='string'?modal:'',version:typeof state==='object'?state?.version:-1,
           controls:Array.from(document.querySelectorAll('[data-act]')).filter(x=>x.offsetWidth>0&&!x.disabled).map(e=>e.dataset.act),
           flags:Array.from(document.querySelectorAll('svg:not(.coast)')).filter(s=>!s.children.length).map(e=>e.parentElement.dataset.act||e.parentElement.className),
           toast:document.querySelector('#toasts,#toast')?.textContent,
           positions:Array.from(document.querySelectorAll('#mast,#desk,.target,.shelf,#ticket,#line,#read-list,#stage,iframe')).map(box),
           clipped:Array.from(document.querySelectorAll('#ticket button,#ticket select,#desk button:not(.item-open),.target .tools')).filter(e=>{
             if(!e.offsetWidth||e.closest('.rowlist'))return false;
             const rect=e.getBoundingClientRect(),wrap=e.closest('#ticket,#desk').getBoundingClientRect();
             return rect.left<wrap.left-1||rect.top<wrap.top-1||rect.right>wrap.right+1||rect.bottom>wrap.bottom+1;
           }).map(e=>e.dataset.act||e.id||e.className)};
    })()");
    async void Probe(){
        try{
            await Ready();
            await Report("ready",new{ok=true,metrics=await Metrics(core!)});
            var end=DateTime.UtcNow.AddMinutes(4);
            int number=1;
            while(!IsDisposed&&DateTime.UtcNow<end){
                string file=PathFor("request-"+number+".json");
                if(!File.Exists(file)){await Task.Delay(30);continue;}
                string json;
                try{
                    using var input=new FileStream(file,FileMode.Open,FileAccess.Read,FileShare.ReadWrite|FileShare.Delete);
                    using var reader=new StreamReader(input,Encoding.UTF8);
                    json=await reader.ReadToEndAsync();
                }catch(IOException){await Task.Delay(45);continue;}
                var p=JsonSerializer.Deserialize<JsonElement>(json);
                string label="answer-"+number++;
                if(p.Str("op")=="end"){
                    await Report(label,new{ok=true,result=true});break;
                }
                try{var result=await Command(p);await Report(label,new{ok=true,result});}
                catch(Exception ex){await Report(label,new{ok=false,error=ex.ToString()});}
                end=DateTime.UtcNow.AddMinutes(4);
            }
            closing=true;pulse.Stop();trial?.Close();await station.DisposeAsync();
            okClose=true;Close();
        }catch(Exception ex){Fail(ex.ToString());}
    }
}
sealed partial class Station
{
    internal void TestClock(string what){
        lock(Gate){
            if(live==null)return;
            if(what=="pair"&&live.Pair!=null)live.Pair.Expiry=HubUtil.Now-1000;
            if(what=="offer"&&live.Offer!=null)live.Offer.Updated=HubUtil.Now-6*60000;
            if(what=="connection")live.Deadline=HubUtil.Now-1000;
        }
    }
}
#endif
