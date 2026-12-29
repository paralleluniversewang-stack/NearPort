using System;
using System.IO;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Collections.Generic;

class AppMark{
    static byte[] Render(int n){
        using(var image=new Bitmap(n,n,PixelFormat.Format32bppArgb))
        using(var g=Graphics.FromImage(image))
        using(var file=new MemoryStream()){
            g.SmoothingMode=SmoothingMode.HighQuality;
            g.ScaleTransform(n/256f,n/256f);
            using(var bg=new SolidBrush(Color.FromArgb(7,60,64)))
            using(var cream=new SolidBrush(Color.FromArgb(255,252,239)))
            using(var mint=new SolidBrush(Color.FromArgb(129,231,190)))
            using(var orange=new SolidBrush(Color.FromArgb(255,138,82)))
            using(var path=new GraphicsPath()){
                path.AddArc(5,5,104,104,180,90);path.AddArc(147,5,104,104,270,90);path.AddArc(147,147,104,104,0,90);path.AddArc(5,147,104,104,90,90);path.CloseFigure();
                g.FillPath(bg,path);
                g.FillEllipse(orange,165,42,44,44);
                g.FillPolygon(cream,new[]{new Point(128,36),new Point(128,150),new Point(85,154),new Point(42,165)});
                g.FillPolygon(mint,new[]{new Point(145,72),new Point(213,160),new Point(180,155),new Point(145,160)});
                using(var line=new Pen(cream,14)){
                    line.StartCap=LineCap.Round;line.EndCap=LineCap.Round;
                    g.DrawCurve(line,new[]{new Point(43,185),new Point(63,192),new Point(107,181),new Point(150,192),new Point(194,181),new Point(213,185)},.6f);
                }
            }
            image.Save(file,ImageFormat.Png);return file.ToArray();
        }
    }
    static void Main(string[] args){
        int[] sizes={16,24,32,48,64,128,256};var b=new List<byte[]>();foreach(int s in sizes)b.Add(Render(s));
        using(var w=new BinaryWriter(File.Create(args[0]))){
            w.Write((short)0);w.Write((short)1);w.Write((short)b.Count);int offset=6+16*b.Count;
            for(int i=0;i<b.Count;i++){
                w.Write((byte)sizes[i]);w.Write((byte)sizes[i]);w.Write((short)0);w.Write((short)1);w.Write((short)32);w.Write(b[i].Length);w.Write(offset);offset+=b[i].Length;
            }
            foreach(var data in b)w.Write(data);
        }
    }
}
