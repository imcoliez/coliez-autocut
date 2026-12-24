// Coliez Studio kurulum sihirbazi (.NET Framework 4.x, Windows 10/11'de hazir gelir; ek bir sey gerekmez).
// Derleme: installer\build.ps1 (Windows'un kendi csc.exe'si). Eklenti paketi (ColiezAutoCut.zip) exe'nin icine gomulur:
// internet olmasa da eklenti kurulur; yerel yapay zeka internetten (kaynak + GitHub yedegi) iner.
// Gorunum: sade koyu lacivert, 8 px izgara, ust bant (logo + adim gostergesi), alt bant (dugmeler). Tum olculer
// Theme.S() ile ekran olcegine (DPI) gore buyur; yazilar Segoe UI Variable (yoksa Segoe UI).
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;

[assembly: AssemblyTitle("Coliez Studio Kurulum")]
[assembly: AssemblyProduct("Coliez Studio")]
[assembly: AssemblyCompany("Coliez")]
[assembly: AssemblyDescription("Coliez Studio Kurulum")]
[assembly: AssemblyVersion("2.0.0.0")]

namespace ColiezStudioSetup
{
    // arayuz dili: Windows dili Turkce ise Turkce, degilse Ingilizce (/lang:tr veya /lang:en ile zorlanir)
    static class Lang
    {
        public static bool En;
        public static string T(string tr, string en) { return En ? en : tr; }
    }

    static class Theme
    {
        // zeminler (koyudan aciga)
        public static readonly Color Chrome = Color.FromArgb(9, 15, 28);      // ust/alt bant, pencere basligi
        public static readonly Color Bg = Color.FromArgb(13, 21, 38);         // icerik
        public static readonly Color Surface = Color.FromArgb(19, 29, 51);    // dugme, cubuk yolu
        public static readonly Color SurfaceHi = Color.FromArgb(25, 38, 66);  // uzerine gelince
        public static readonly Color Inset = Color.FromArgb(8, 13, 25);       // kayit kutusu
        // cizgiler
        public static readonly Color Line = Color.FromArgb(30, 42, 68);
        public static readonly Color LineHi = Color.FromArgb(48, 64, 98);
        // vurgu
        public static readonly Color Accent = Color.FromArgb(46, 108, 230);
        public static readonly Color AccentHi = Color.FromArgb(62, 124, 244);
        public static readonly Color AccentLo = Color.FromArgb(36, 92, 202);
        public static readonly Color AccentDim = Color.FromArgb(28, 52, 98);
        public static readonly Color FocusRing = Color.FromArgb(140, 178, 255);
        // yazi
        public static readonly Color Fg = Color.FromArgb(232, 238, 248);
        public static readonly Color FgSoft = Color.FromArgb(184, 195, 216);
        public static readonly Color Muted = Color.FromArgb(126, 140, 168);
        public static readonly Color Faint = Color.FromArgb(82, 96, 124);
        // durum
        public static readonly Color Ok = Color.FromArgb(52, 186, 110);
        public static readonly Color Bad = Color.FromArgb(240, 113, 113);
        public static readonly Color Warn = Color.FromArgb(236, 186, 84);     // calisti ama eksikli (ekran karti kullanilmadi)

        public static float Scale = 1f;
        public static int S(float v) { return (int)Math.Round(v * Scale); }

        static readonly Dictionary<string, Font> cache = new Dictionary<string, Font>();
        static string Pick(string a, string b)
        {
            try { using (new FontFamily(a)) return a; } catch { return b; }
        }
        static readonly string FamText = Pick("Segoe UI Variable Text", "Segoe UI");
        static readonly string FamSemi = Pick("Segoe UI Variable Text Semibold", "Segoe UI Semibold");
        static readonly string FamDisplay = Pick("Segoe UI Variable Display Semib", "Segoe UI Semibold");
        static Font Get(string fam, float pt)
        {
            string k = fam + "|" + pt;
            Font f;
            if (!cache.TryGetValue(k, out f)) { f = new Font(fam, pt, FontStyle.Regular); cache[k] = f; }
            return f;
        }
        public static Font Text(float pt) { return Get(FamText, pt); }
        public static Font Semi(float pt) { return Get(FamSemi, pt); }
        public static Font Display(float pt) { return Get(FamDisplay, pt); }
        public static Font Mono(float pt) { return Get("Consolas", pt); }

        public static GraphicsPath Round(RectangleF r, float rad)
        {
            var p = new GraphicsPath(); float d = rad * 2;
            if (d <= 0) { p.AddRectangle(r); return p; }
            p.AddArc(r.X, r.Y, d, d, 180, 90); p.AddArc(r.Right - d, r.Y, d, d, 270, 90);
            p.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90); p.AddArc(r.X, r.Bottom - d, d, d, 90, 90); p.CloseFigure();
            return p;
        }
        public static void Hq(Graphics g)
        {
            g.SmoothingMode = SmoothingMode.AntiAlias; g.PixelOffsetMode = PixelOffsetMode.HighQuality;
            g.InterpolationMode = InterpolationMode.HighQualityBicubic;
        }
    }

    // titremeyen panel; istenirse ustune/altina ince ayirici cizgi
    class Pane : Panel
    {
        public bool LineTop, LineBottom;
        public Pane() { DoubleBuffered = true; SetStyle(ControlStyles.ResizeRedraw, true); }
        protected override void OnPaint(PaintEventArgs e)
        {
            base.OnPaint(e);
            using (var p = new Pen(Theme.Line))
            {
                if (LineTop) e.Graphics.DrawLine(p, 0, 0, Width, 0);
                if (LineBottom) e.Graphics.DrawLine(p, 0, Height - 1, Width, Height - 1);
            }
        }
    }

    // ortak dugme temeli: uzerine gelme / basma / klavye odagi durumlarini tutar, cizimi alt sinif yapar
    abstract class PaintedButton : Button
    {
        protected bool hover, down;
        protected PaintedButton()
        {
            SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.ResizeRedraw, true);
            Cursor = Cursors.Hand; FlatStyle = FlatStyle.Flat;
        }
        protected override void OnMouseEnter(EventArgs e) { hover = true; Invalidate(); base.OnMouseEnter(e); }
        protected override void OnMouseLeave(EventArgs e) { hover = false; down = false; Invalidate(); base.OnMouseLeave(e); }
        protected override void OnMouseDown(MouseEventArgs e) { if (e.Button == MouseButtons.Left) { down = true; Invalidate(); } base.OnMouseDown(e); }
        protected override void OnMouseUp(MouseEventArgs e) { down = false; Invalidate(); base.OnMouseUp(e); }
        protected override void OnGotFocus(EventArgs e) { Invalidate(); base.OnGotFocus(e); }
        protected override void OnLostFocus(EventArgs e) { Invalidate(); base.OnLostFocus(e); }
        protected override void OnEnabledChanged(EventArgs e) { Cursor = Enabled ? Cursors.Hand : Cursors.Default; Invalidate(); base.OnEnabledChanged(e); }
        protected bool Ring { get { return Focused && ShowFocusCues; } }
        protected RectangleF Box { get { return new RectangleF(0.5f, 0.5f, Width - 1f, Height - 1f); } }

        protected void FillBox(Graphics g, Color fill, Color border)
        {
            g.Clear(Parent != null ? Parent.BackColor : Theme.Bg);
            Theme.Hq(g);
            using (var path = Theme.Round(Box, Theme.S(4)))
            using (var b = new SolidBrush(fill)) using (var p = new Pen(border))
            { g.FillPath(b, path); g.DrawPath(p, path); }
            if (Ring)
                using (var path = Theme.Round(new RectangleF(2.5f, 2.5f, Width - 5f, Height - 5f), Theme.S(3)))
                using (var p = new Pen(Theme.FocusRing)) g.DrawPath(p, path);
        }
    }

    // ana / ikincil eylem dugmesi
    class FlatButton : PaintedButton
    {
        readonly bool primary;
        public FlatButton(string text, bool primary)
        {
            Text = text; this.primary = primary; Font = Theme.Semi(10);
            Size = new Size(Theme.S(136), Theme.S(40));
        }
        protected override void OnPaint(PaintEventArgs e)
        {
            Color fill, border, fg;
            if (!Enabled) { fill = Theme.Surface; border = Theme.Line; fg = Theme.Faint; }
            else if (primary)
            {
                fill = down ? Theme.AccentLo : hover ? Theme.AccentHi : Theme.Accent; border = fill; fg = Color.White;
            }
            else
            {
                fill = down ? Theme.Surface : hover ? Theme.SurfaceHi : Theme.Bg; border = hover ? Theme.LineHi : Theme.Line; fg = Theme.Fg;
            }
            FillBox(e.Graphics, fill, border);
            TextRenderer.DrawText(e.Graphics, Text, Font, ClientRectangle, fg,
                TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.SingleLine | TextFormatFlags.NoPrefix);
        }
    }

    // marka baglanti dugmesi: solda markanin renkli logosu, yaninda adi ve bir satir aciklama, sagda ince ok
    // (kendimiz ciziyoruz: yazi asla kaybolmaz)
    class LinkButton : PaintedButton
    {
        readonly Image icon; readonly string desc;
        public LinkButton(string text, string desc, Image icon) { Text = text; this.desc = desc ?? ""; this.icon = icon; Font = Theme.Semi(10); }
        protected override void OnPaint(PaintEventArgs e)
        {
            var g = e.Graphics;
            FillBox(g, down ? Theme.Bg : hover ? Theme.SurfaceHi : Theme.Surface, hover ? Theme.LineHi : Theme.Line);
            int x = Theme.S(16);
            if (icon != null) { g.DrawImage(icon, x, (Height - icon.Height) / 2, icon.Width, icon.Height); x += icon.Width + Theme.S(14); }
            var f = TextFormatFlags.NoPadding | TextFormatFlags.SingleLine | TextFormatFlags.NoPrefix | TextFormatFlags.EndEllipsis;
            var df = Theme.Text(8.5f);
            int right = Width - Theme.S(36);
            int h1 = TextRenderer.MeasureText(g, Text, Font, Size.Empty, f).Height;
            int h2 = TextRenderer.MeasureText(g, desc, df, Size.Empty, f).Height;
            int gap = Theme.S(2), y = (Height - h1 - gap - h2) / 2;
            TextRenderer.DrawText(g, Text, Font, new Rectangle(x, y, right - x, h1), Theme.Fg, f);
            TextRenderer.DrawText(g, desc, df, new Rectangle(x, y + h1 + gap, right - x, h2), hover ? Theme.FgSoft : Theme.Muted, f);
            float cx = Width - Theme.S(20), cy = Height / 2f, k = Theme.S(4);
            using (var p = new Pen(hover ? Theme.Fg : Theme.Faint, Math.Max(1.5f, Theme.Scale * 1.5f)) { StartCap = LineCap.Round, EndCap = LineCap.Round, LineJoin = LineJoin.Round })
                g.DrawLines(p, new[] { new PointF(cx - k / 2, cy - k), new PointF(cx + k / 2, cy), new PointF(cx - k / 2, cy + k) });
        }
    }

    // yesil ilerleme cubugu (Windows'un hazir cubugu renk degistirmeye izin vermez): ince, duz, uclari yuvarlak
    class GreenBar : Control
    {
        double value;
        public double Value { get { return value; } set { this.value = Math.Max(0, Math.Min(1, value)); Invalidate(); } }
        public GreenBar() { SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint | ControlStyles.ResizeRedraw, true); }
        protected override void OnPaint(PaintEventArgs e)
        {
            var g = e.Graphics;
            g.Clear(Parent != null ? Parent.BackColor : Theme.Bg);
            Theme.Hq(g);
            float h = Height, w = Width;
            using (var track = Theme.Round(new RectangleF(0, 0, w, h), h / 2))
            {
                using (var bg = new SolidBrush(Theme.Surface)) g.FillPath(bg, track);
                float fw = (float)(w * value);
                if (fw < 1) return;
                g.SetClip(track);
                using (var fg = new SolidBrush(Theme.Ok))
                using (var p = Theme.Round(new RectangleF(0, 0, Math.Max(fw, h), h), h / 2)) g.FillPath(fg, p);
                g.ResetClip();
            }
        }
    }

    // ust banttaki adim gostergesi: (1) Hos geldin — (2) Kurulum — (3) Bitti, saga yasli
    class StepIndicator : Control
    {
        readonly string[] Names = { Lang.T("Hoş geldin", "Welcome"), Lang.T("Kurulum", "Install"), Lang.T("Bitti", "Done") };
        int step;
        public int Step { get { return step; } set { step = value; Invalidate(); } }
        public StepIndicator() { SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint | ControlStyles.ResizeRedraw, true); }
        protected override void OnPaint(PaintEventArgs e)
        {
            var g = e.Graphics;
            g.Clear(Parent != null ? Parent.BackColor : Theme.Chrome);
            Theme.Hq(g);
            int d = Theme.S(20), gap = Theme.S(8), link = Theme.S(24), pad = Theme.S(12);
            var flags = TextFormatFlags.NoPadding | TextFormatFlags.SingleLine | TextFormatFlags.VerticalCenter | TextFormatFlags.NoPrefix;
            var widths = new int[Names.Length]; int total = 0;
            for (int i = 0; i < Names.Length; i++)
            {
                var f = i == step ? Theme.Semi(9) : Theme.Text(9);
                widths[i] = TextRenderer.MeasureText(g, Names[i], f, Size.Empty, flags).Width;
                total += d + gap + widths[i] + (i < Names.Length - 1 ? pad + link + pad : 0);
            }
            int x = Width - total, cy = Height / 2;
            for (int i = 0; i < Names.Length; i++)
            {
                var r = new RectangleF(x + 0.5f, cy - d / 2f + 0.5f, d - 1, d - 1);
                if (i < step)
                {
                    using (var b = new SolidBrush(Theme.AccentDim)) g.FillEllipse(b, r);
                    using (var p = new Pen(Theme.FocusRing, Math.Max(1.5f, Theme.Scale * 1.6f)) { StartCap = LineCap.Round, EndCap = LineCap.Round, LineJoin = LineJoin.Round })
                        g.DrawLines(p, new[] {
                            new PointF(r.X + d * 0.30f, r.Y + d * 0.52f), new PointF(r.X + d * 0.45f, r.Y + d * 0.66f), new PointF(r.X + d * 0.71f, r.Y + d * 0.36f) });
                }
                else if (i == step)
                {
                    using (var b = new SolidBrush(Theme.Accent)) g.FillEllipse(b, r);
                    TextRenderer.DrawText(g, (i + 1).ToString(), Theme.Semi(8), Rectangle.Round(r), Color.White,
                        TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.NoPadding);
                }
                else
                {
                    using (var p = new Pen(Theme.LineHi)) g.DrawEllipse(p, r);
                    TextRenderer.DrawText(g, (i + 1).ToString(), Theme.Text(8), Rectangle.Round(r), Theme.Muted,
                        TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.NoPadding);
                }
                x += d + gap;
                var col = i == step ? Theme.Fg : i < step ? Theme.FgSoft : Theme.Muted;
                TextRenderer.DrawText(g, Names[i], i == step ? Theme.Semi(9) : Theme.Text(9), new Rectangle(x, 0, widths[i] + 2, Height), col, flags);
                x += widths[i];
                if (i < Names.Length - 1)
                {
                    using (var p = new Pen(i < step ? Theme.AccentDim : Theme.Line, Math.Max(1, Theme.Scale)))
                        g.DrawLine(p, x + pad, cy + 0.5f, x + pad + link, cy + 0.5f);
                    x += pad + link + pad;
                }
            }
        }
    }

    // kucuk numara rozeti (bitis sayfasindaki adimlar)
    // Calisan logo: kareler img/logo.svg'den uretilir (logo_uret.py: 8 sutun, 48 kare, 4 saniyelik dongu)
    class LiveLogo : Control
    {
        const int Cols = 8, Count = 48, LoopMs = 4000, Still = 16;
        static Image sheet;
        readonly System.Windows.Forms.Timer timer = new System.Windows.Forms.Timer { Interval = LoopMs / Count };
        int last = -1;
        public LiveLogo(int size)
        {
            Size = new Size(size, size); TabStop = false;
            SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint | ControlStyles.SupportsTransparentBackColor, true);
            if (sheet == null)
            {
                var s = System.Reflection.Assembly.GetExecutingAssembly().GetManifestResourceStream("logo_anim.png");
                if (s != null) sheet = Image.FromStream(s);
            }
            timer.Tick += delegate { if (Frame() != last) Invalidate(); };
            timer.Enabled = SystemInformation.UIEffectsEnabled;   // Windows'ta hareketler kapaliysa duran logo
        }
        int Frame() { return timer.Enabled ? (Environment.TickCount & int.MaxValue) % LoopMs * Count / LoopMs : Still; }
        protected override void OnPaint(PaintEventArgs e)
        {
            if (sheet == null) return;
            last = Frame();
            int cell = sheet.Width / Cols;
            Theme.Hq(e.Graphics);
            e.Graphics.DrawImage(sheet, ClientRectangle, new Rectangle(last % Cols * cell, last / Cols * cell, cell, cell), GraphicsUnit.Pixel);
        }
        protected override void Dispose(bool on) { if (on) timer.Dispose(); base.Dispose(on); }
    }

    class Badge : Control
    {
        public Badge(string text) { Text = text; SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint, true); }
        protected override void OnPaint(PaintEventArgs e)
        {
            var g = e.Graphics; g.Clear(Parent != null ? Parent.BackColor : Theme.Bg); Theme.Hq(g);
            var r = new RectangleF(0.5f, 0.5f, Width - 1, Height - 1);
            using (var b = new SolidBrush(Theme.Surface)) g.FillEllipse(b, r);
            using (var p = new Pen(Theme.LineHi)) g.DrawEllipse(p, r);
            TextRenderer.DrawText(g, Text, Theme.Semi(8.5f), ClientRectangle, Theme.FgSoft,
                TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.NoPadding);
        }
    }

    // bitis sayfasindaki sonuc isareti: yesil tik ya da kirmizi unlem (cizim; emoji degil)
    class ResultMark : Control
    {
        readonly bool ok;
        public ResultMark(bool ok) { this.ok = ok; SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint, true); }
        protected override void OnPaint(PaintEventArgs e)
        {
            var g = e.Graphics; g.Clear(Parent != null ? Parent.BackColor : Theme.Bg); Theme.Hq(g);
            var c = ok ? Theme.Ok : Theme.Bad; float d = Width, sw = Math.Max(2f, d / 16f);
            var r = new RectangleF(sw / 2, sw / 2, d - sw, d - sw);
            using (var b = new SolidBrush(Color.FromArgb(28, c))) g.FillEllipse(b, r);
            using (var p = new Pen(c, sw / 1.5f)) g.DrawEllipse(p, r);
            using (var p = new Pen(c, sw) { StartCap = LineCap.Round, EndCap = LineCap.Round, LineJoin = LineJoin.Round })
            {
                if (ok) g.DrawLines(p, new[] { new PointF(d * 0.30f, d * 0.52f), new PointF(d * 0.44f, d * 0.65f), new PointF(d * 0.70f, d * 0.37f) });
                else
                {
                    g.DrawLine(p, d / 2, d * 0.30f, d / 2, d * 0.56f);
                    using (var b = new SolidBrush(c)) g.FillEllipse(b, d / 2 - sw * 0.7f, d * 0.68f - sw * 0.7f, sw * 1.4f, sw * 1.4f);
                }
            }
        }
    }

    class MainForm : Form
    {
        const string Version = "2.0.0";
        // sira sabit: ByNoGame, YouTube, Discord, Instagram (ByNoGame dugmesinde yalnizca "ByNoGame" yazar)
        static string T(string tr, string en) { return Lang.T(tr, en); }
        static readonly string[][] Links = {
            new[] { "ByNoGame", "https://donate.bynogame.com/imcoliez", T("Destek ol, geliştirmeye katkı sağla", "Support the project's development") },
            new[] { "YouTube", "https://www.youtube.com/@imcoliez", T("Yeni videolar ve güncellemeler", "New videos and updates") },
            new[] { "Discord", "https://discord.gg/eXbFM9CPW8", T("Soru sor, toplulukla tanış", "Ask questions, meet the community") },
            new[] { "Instagram", "https://instagram.com/imcoliez", T("Paylaşımlar ve duyurular", "Posts and announcements") },
        };
        static readonly string Intro = T(
            "Merhaba, ben Coliez. Coliez Studio'yu kendi videolarımı hızlandırmak için yaptım; saatler süren işler " +
            "dakikalara iniyor. Beğenirsen sağdaki bağlantılardan abone olman ya da küçük bir destek bana çok güç verir.",
            "Hi, I'm Coliez. I made Coliez Studio to speed up my own videos: work that used to take hours now takes " +
            "minutes. If you like it, subscribing or a little support through the links on the right means a lot to me.");
        static readonly string[][] Features = {
            new[] { "Chat Coliez", T("Ücretsiz yapay zekâ: sor, işi yaptır", "Free AI: ask it, let it do the job") },
            new[] { T("Kesim", "Cuts"), T("Sessiz ve boş anları atar", "Removes silent and dead moments") },
            new[] { T("Altyazı", "Subtitles"), T("Konuşmayı yazıya döker", "Turns speech into text") },
            new[] { T("Sansür", "Censoring"), T("Küfürleri ördek sesiyle kapatır", "Covers swearing with a duck sound") },
            new[] { "Shorts", T("En iyi anlardan dikey video", "Vertical clips of the best moments") },
            new[] { T("Kapak", "Thumbnails"), T("Videonun karesinden 10 seçenek", "10 options from your video's frames") },
            new[] { T("Başlık ve açıklama", "Title and description"), T("Kanalının düzenine uygun", "In your channel's own style") },
            new[] { T("Kanal ekranı", "Channel screen"), T("Abone ve izlenmelerin tek yerde", "Your subscribers and views in one place") },
            new[] { T("Fragman", "Teaser"), T("Başa en iyi anlardan kısa giriş", "A short opening from the best moments") },
            new[] { T("Abone paneli", "Subscribe panel"), T("Abone, beğeni, yorum dediğin anda", "The moment you ask for it") },
        };
        static readonly string WhatInstalls = T(
            "Premiere eklentisi, altyazı motoru ve altyazıyı denetleyen, en iyi anları seçen, kapağı, başlığı ve açıklamayı hazırlayan ve Chat Coliez'i konuşturan yerel yapay zekâ. " +
            "Videoların hiçbir yere gönderilmeden işlenebilsin diye hepsi bilgisayarına kurulur. Tamamen ücretsiz; hesap ya da abonelik yok.",
            "The Premiere extension, the subtitle engine and a local AI that proofreads subtitles, picks the best moments and creates your thumbnail, title and description, and talks to you as Chat Coliez. " +
            "Everything is installed on your computer, so your videos never leave it. Completely free; no account, no subscription.");

        // pencere: 880 x 600 (8 px izgara); ust bant 72, alt bant 72, icerik kenar boslugu 32
        // giris sayfasi iki sutun: sol 480 (tanitim), 32 bosluk, sag 304 (baglantilar + bu bilgisayar)
        const int W = 880, H = 600, Band = 72, M = 32, LW = 480, RX = M + LW + 32, RW = W - M - RX;

        readonly Pane header = new Pane { LineBottom = true };
        readonly Pane footer = new Pane { LineTop = true };
        readonly Pane page = new Pane();
        readonly StepIndicator steps = new StepIndicator();
        readonly Label status = new Label();
        readonly GreenBar bar = new GreenBar();
        readonly Label total = new Label();
        readonly TextBox log = new TextBox();
        readonly Label[] planVal = new Label[4];
        readonly Label purpose = new Label();
        string lastLogged;
        Label note;
        FlatButton go;
        string work, ext;
        bool unpackedFull; // false: plan icin yalnizca scripts/ ve CSXS/ cikarildi
        bool busy, planKnown, planOk;   // planKnown: disk bilgisi gercekten okunabildi
        // pencere kurulum sirasinda kapatildi: ikinci betik baslatilmaz, bitis sayfasi kurulmaz
        volatile bool cancelled;
        // kurulum betiklerinin "yer yetmiyor" cikis kodu (setup-runtime.ps1 / setup-ai.ps1 exit 3)
        const int ExitNoSpace = 3;
        // setup-ai.ps1: curl.exe yok (4); setup-ai/setup-runtime: internete ulasilamadi (5)
        const int ExitNoCurl = 4, ExitNoNet = 5;
        static volatile Process proc;
        // kurulum kaydi (Belgeler\ColiezAutoCut\kurulum_log.txt): iki betigin her satiri geldigi anda yazilir
        StreamWriter logw;
        readonly object logLock = new object();
        string lastProgLabel;
        DateTime installStart;
        bool crashed;
        // PowerShell betik calistirmayi engelleyen kurumsal/guvenlik politikasi (ExecutionPolicy GPO, AppLocker, ConstrainedLanguage)
        volatile bool psBlocked;
        static string LogPath { get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments), "ColiezAutoCut", "kurulum_log.txt"); } }
        static string RuntimeDir { get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "ColiezAutoCut", "runtime"); } }

        static int S(float v) { return Theme.S(v); }

        public MainForm()
        {
            using (var g = CreateGraphics()) Theme.Scale = g.DpiX / 96f;
            Text = "Coliez Studio " + Version + T(" Kurulum", " Setup");
            ClientSize = new Size(S(W), S(H)); FormBorderStyle = FormBorderStyle.FixedSingle; MaximizeBox = false;
            StartPosition = FormStartPosition.CenterScreen; BackColor = Theme.Bg; ForeColor = Theme.Fg; Font = Theme.Text(10);
            try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }

            page.Dock = DockStyle.Fill; page.BackColor = Theme.Bg;
            header.Dock = DockStyle.Top; header.Height = S(Band); header.BackColor = Theme.Chrome;
            footer.Dock = DockStyle.Bottom; footer.Height = S(Band); footer.BackColor = Theme.Chrome;
            Controls.Add(page); Controls.Add(footer); Controls.Add(header);
            BuildHeader();

            ShowWelcome();
            FormClosing += (s, e) => {
                if (!busy) return;
                if (MessageBox.Show(T("Kurulum sürüyor. Kapatırsan kaldığı yerden sonra devam eder. Kapatılsın mı?",
                    "Setup is still running. If you close it, it will pick up where it left off next time. Close anyway?"), Text,
                    MessageBoxButtons.YesNo, MessageBoxIcon.Warning) != DialogResult.Yes) { e.Cancel = true; return; }
                cancelled = true;
                try { if (proc != null && !proc.HasExited) KillTree(proc.Id); } catch { }
            };
        }

        // Windows 11: pencere basligini ust bantla ayni renge boya (eski Windows'ta sessizce gecer)
        [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int value, int size);
        [DllImport("uxtheme.dll", CharSet = CharSet.Unicode)] static extern int SetWindowTheme(IntPtr hwnd, string app, string idList);
        // kayit kutusunun kaydirma cubugu: Windows 10/11 koyu tema (eskilerde sessizce gecer)
        static void DarkScroll(Control c) { try { SetWindowTheme(c.Handle, "DarkMode_Explorer", null); } catch { } }
        static int ColorRef(Color c) { return c.R | (c.G << 8) | (c.B << 16); }
        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            try
            {
                int on = 1; DwmSetWindowAttribute(Handle, 20, ref on, 4);
                int cap = ColorRef(Theme.Chrome); DwmSetWindowAttribute(Handle, 35, ref cap, 4);
                int txt = ColorRef(Theme.FgSoft); DwmSetWindowAttribute(Handle, 36, ref txt, 4);
                int brd = ColorRef(Theme.Line); DwmSetWindowAttribute(Handle, 34, ref brd, 4);
            }
            catch { }
        }

        void BuildHeader()
        {
            var pic = new LiveLogo(S(52)) { Location = new Point(S(M - 4), S(11)), BackColor = Theme.Chrome };
            var t = L("Coliez Studio", Theme.Semi(11), Theme.Fg); t.Location = new Point(S(M + 48 + 10), S(16)); t.Size = new Size(S(200), S(22));
            var v = L(T("Kurulum · sürüm ", "Setup · version ") + Version, Theme.Text(8.5f), Theme.Muted); v.Location = new Point(S(M + 48 + 10), S(38)); v.Size = new Size(S(200), S(18));
            steps.Location = new Point(S(280), 0); steps.Size = new Size(S(W - M - 280), S(Band - 1)); steps.BackColor = Theme.Chrome;
            header.Controls.AddRange(new Control[] { pic, t, v, steps });
        }

        // markalarin kendi logolari (simple-icons, CC0; ByNoGame: sitesinin simgesi)
        static Image BrandIcon(string name, int size)
        {
            var s = Assembly.GetExecutingAssembly().GetManifestResourceStream(name);
            if (s == null) return null;
            using (var src = Image.FromStream(s))
            {
                var bmp = new Bitmap(size, size);
                using (var g = Graphics.FromImage(bmp)) { Theme.Hq(g); g.DrawImage(src, 0, 0, size, size); }
                return bmp;
            }
        }

        static Label L(string text, Font font, Color color)
        {
            return new Label { Text = text, Font = font, ForeColor = color, AutoSize = false, BackColor = Color.Transparent, UseMnemonic = false };
        }
        Label At(Label l, int x, int y, int w, int h) { l.Location = new Point(S(x), S(y)); l.Size = new Size(S(w), S(h)); return l; }
        static Label Rule(int x, int y, int w) { return new Label { BackColor = Theme.Line, Location = new Point(S(x), S(y)), Size = new Size(S(w), 1) }; }
        static Label Caption(string text) { return L(text, Theme.Semi(8), Theme.Muted); }

        // sag sutunu soldan ayiran ince dikey cizgi (her sayfada ayni yerde)
        void ColumnRule() { page.Controls.Add(new Label { BackColor = Theme.Line, Location = new Point(S(RX - 16), S(28)), Size = new Size(1, S(404)) }); }

        // yapimci satiri: logo + "Yapimci: Coliez" + YouTube adi (her sayfanin sag sutununda)
        void AddCreator(int x, int y, int w)
        {
            page.Controls.Add(new LiveLogo(S(46)) { Location = new Point(S(x - 2), S(y - 2)), BackColor = Theme.Bg });
            page.Controls.Add(At(L(T("Yapımcı: Coliez", "Made by Coliez"), Theme.Semi(11), Theme.Fg), x + 52, y + 1, w - 52, 22));
            page.Controls.Add(At(L(T("Hesaplarım", "My accounts"), Theme.Text(8.5f), Theme.Muted), x + 52, y + 22, w - 52, 18));
        }

        // sirasi sabit 4 baglanti dugmesi (ByNoGame, YouTube, Discord, Instagram)
        void AddLinks(int x, int y, int w, int h, int pitch)
        {
            for (int i = 0; i < Links.Length; i++)
            {
                var lk = Links[i];
                var b = new LinkButton(lk[0], lk[2], BrandIcon(lk[0].ToLowerInvariant() + ".png", S(24))) { Location = new Point(S(x), S(y + i * pitch)), Size = new Size(S(w), S(h)) };
                string url = lk[1];
                b.Click += (s, e) => { try { Process.Start(new ProcessStartInfo(url) { UseShellExecute = true }); } catch { } };
                page.Controls.Add(b);
            }
        }

        void ClearPages(int step)
        {
            page.Controls.Clear(); footer.Controls.Clear(); steps.Step = step;
        }

        // ---------------------------------------------------------------- 1) giris
        // icerik alani 880 x 456. Sol: baslik 28, tanitim 76, neler yapar 152-336, ne kurulacak 352-440.
        // Sag: yapimci 28-68, destek ol / takip et 92-316, bu bilgisayar 340-450.
        void ShowWelcome()
        {
            ClearPages(0);
            page.Controls.Add(At(L(T("Kuruluma hoş geldin", "Welcome to the setup"), Theme.Display(18), Theme.Fg), M - 2, 28, LW, 40));
            page.Controls.Add(At(L(Intro, Theme.Text(10), Theme.FgSoft), M, 76, LW, 64));

            page.Controls.Add(At(Caption(T("NELER YAPAR", "WHAT IT DOES")), M, 144, LW, 16));
            for (int i = 0; i < Features.Length; i++)
            {
                int x = M + (i % 2) * (232 + 16), y = 164 + (i / 2) * 35;
                page.Controls.Add(new Label { BackColor = Theme.AccentDim, Location = new Point(S(x), S(y + 3)), Size = new Size(Math.Max(2, S(2)), S(30)) });
                page.Controls.Add(At(L(Features[i][0], Theme.Semi(9.5f), Theme.Fg), x + 12, y, 220, 18));
                page.Controls.Add(At(L(Features[i][1], Theme.Text(8.5f), Theme.Muted), x + 12, y + 18, 220, 18));
            }

            page.Controls.Add(At(Caption(T("NE KURULACAK", "WHAT GETS INSTALLED")), M, 353, LW, 16));
            page.Controls.Add(At(L(WhatInstalls, Theme.Text(9.5f), Theme.FgSoft), M, 376, LW, 72));

            ColumnRule();
            AddCreator(RX, 28, RW);
            page.Controls.Add(At(Caption(T("DESTEK OL · TAKİP ET", "SUPPORT · FOLLOW")), RX, 92, RW, 16));
            AddLinks(RX, 116, RW, 44, 52);

            page.Controls.Add(At(Caption(T("BU BİLGİSAYAR", "THIS COMPUTER")), RX, 340, RW, 16));
            string[] keys = { T("Ekran kartı", "Graphics card"), T("Hızlandırma", "Acceleration"), T("İndirme", "Download"), "Disk" };
            for (int i = 0; i < keys.Length; i++)
            {
                page.Controls.Add(At(L(keys[i], Theme.Text(9), Theme.Muted), RX, 362 + i * 22, 96, 22));
                planVal[i] = At(L(i == 0 ? T("Kontrol ediliyor…", "Checking…") : "—", Theme.Text(9), i == 0 ? Theme.FgSoft : Theme.Faint), RX + 96, 362 + i * 22, RW - 96, 22);
                planVal[i].AutoEllipsis = true;
                page.Controls.Add(planVal[i]);
            }

            go = new FlatButton(T("Kur", "Install"), true) { Location = new Point(S(W - M - 136), S(16)), Enabled = false };
            go.Click += (s, e) => StartInstall();
            note = At(L(T("Kurulum yönetici izni istemez (yalnızca gerekirse Microsoft VC++ için bir kez sorar).",
                "Setup doesn't need admin rights (it asks once, only if Microsoft VC++ has to be installed)."), Theme.Text(8.5f), Theme.Muted), M, 16, W - 2 * M - 136 - 24, 40);
            note.TextAlign = ContentAlignment.MiddleLeft;
            footer.Controls.Add(go); footer.Controls.Add(note);
            AcceptButton = go;
            new Thread(PreparePlan) { IsBackground = true }.Start();
        }

        void Ui(Action a) { if (IsHandleCreated && !IsDisposed) BeginInvoke(a); }

        void PreparePlan()
        {
            try
            {
                UnpackScripts();
                string planLine = null;
                RunPs(Path.Combine(ext, "scripts", "setup-ai.ps1"), "-Check -Panel" + LangArg, line => {
                    if (line.StartsWith("PLAN ")) planLine = line.Substring(5);
                });
                Ui(() => ShowPlan(planLine));
            }
            catch (Exception ex) { Ui(() => { SetPlan(0, T("Kontrol edilemedi", "Couldn't check"), Theme.Bad); Warn(T("Kontrol edilemedi: ", "Couldn't check: ") + ex.Message); go.Enabled = true; }); }
        }

        void SetPlan(int i, string text, Color color) { planVal[i].Text = text; planVal[i].ForeColor = color; }

        static string J(string json, string key)
        {
            var m = Regex.Match(json ?? "", "\"" + key + "\"\\s*:\\s*(\"((?:[^\"\\\\]|\\\\.)*)\"|[-0-9.]+)");
            if (!m.Success) return "";
            return m.Groups[2].Success && m.Groups[1].Value.StartsWith("\"") ? Regex.Unescape(m.Groups[2].Value) : m.Groups[1].Value;
        }

        // alt banttaki notu kirmizi uyariya cevir
        void Warn(string text) { note.Text = text; note.ForeColor = Theme.Bad; note.Font = Theme.Semi(9); }

        // Turkcede ondalik ayirici virgul: 9.4 -> 9,4
        static string Dec(string s) { return Lang.En ? (s ?? "") : (s ?? "").Replace('.', ','); }
        // betiklere arayuzle ayni dili ver (kayittaki satirlar da o dilde gelsin)
        static string LangArg { get { return Lang.En ? " -Lang en" : " -Lang tr"; } }

        void ShowPlan(string p)
        {
#if PREVIEW
            PlanAt = DateTime.Now;
#endif
            go.Enabled = true;
            if (p == null) { SetPlan(0, T("Plan alınamadı", "Couldn't read the plan"), Theme.FgSoft); note.Text = T("Plan alınamadı; kurulum yine de yapılabilir.", "Couldn't read the plan; you can still install."); return; }
            string kind = J(p, "paket");
            string how = kind == "vulkan" ? T("Ekran kartında (hızlı)", "On the graphics card (fast)") : T("İşlemcide (daha yavaş)", "On the CPU (slower)");
            double need = Num(J(p, "disk_gb")), free = Num(J(p, "bos_gb"));
            planOk = free >= need + 1; planKnown = true;
            SetPlan(0, J(p, "kart"), Theme.Fg);
            SetPlan(1, how, Theme.Fg);
            SetPlan(2, J(p, "indirme_gb") == "0" ? T("Hepsi zaten yüklü", "Already installed") : "~" + Dec(J(p, "indirme_gb")) + " GB", Theme.Fg);
            SetPlan(3, J(p, "surucu") + ": " + Dec(J(p, "bos_gb")) + T(" GB boş · ~", " GB free · ~") + Dec(J(p, "disk_gb")) + T(" GB gerekli", " GB needed"), planOk ? Theme.Fg : Theme.Bad);
            // kurulum betiginin notu: zayif bilgisayar (ekran karti yok, bellek az) ya da eski NVIDIA surucusu
            bool weak = Regex.IsMatch(p, "\"zayif\"\\s*:\\s*true");
            string hint = J(p, "not");
            if (weak)
                Warn(T("Ayrı ekran kartı yok ve bellek " + Dec(J(p, "ram_gb")) + " GB: başlık, kapak yazısı ve açıklama yazdırmak yavaş olabilir; kapaklar videodaki kareyle hazırlanır. Kesim, altyazı ve Shorts normal çalışır.",
                       "No dedicated graphics card and " + J(p, "ram_gb") + " GB of memory: writing titles, thumbnail text and descriptions may be slow; thumbnails are made from the video frame itself. Cuts, subtitles and Shorts work normally."));
            else if (hint.Length > 0) { note.Text = hint; note.ForeColor = Theme.FgSoft; }
            if (!planOk) Warn(T("Yer yetmiyor: önce ", "Not enough space: free up ") + Math.Ceiling(need + 1 - free) + T(" GB yer aç.", " GB first."));
            note.AutoEllipsis = true;
            go.Focus();
        }

        static double Num(string s) { double d; return double.TryParse(s, System.Globalization.NumberStyles.Any, System.Globalization.CultureInfo.InvariantCulture, out d) ? d : 0; }

        // ---------------------------------------------------------------- 2) kurulum
        void StartInstall()
        {
            if (planKnown && !planOk && MessageBox.Show(T("Diskte yeterli yer görünmüyor. Yine de denensin mi?", "There doesn't seem to be enough disk space. Try anyway?"), Text, MessageBoxButtons.YesNo, MessageBoxIcon.Warning) != DialogResult.Yes) return;
            BuildInstallPage();
            busy = true;
            new Thread(InstallAll) { IsBackground = true }.Start();
        }

        // baslik 28, cubuk 88, toplam 104 (tam genislik). Sol 480: "Su an / Ne ise yarar" 144-208, kayit 248-432.
        // Sag 304: kurulum surerken kanala goz at (yapimci + 4 baglanti) 144-424.
        void BuildInstallPage()
        {
            ClearPages(1);
            AcceptButton = null;
            const int cw = W - 2 * M, kw = 112;
            var t = At(L(T("Kuruluyor", "Installing"), Theme.Display(18), Theme.Fg), M - 2, 28, cw, 40);
            bar.Location = new Point(S(M), S(88)); bar.Size = new Size(S(cw), S(6)); bar.Value = 0;
            total.Font = Theme.Semi(9.5f); total.ForeColor = Theme.Ok; total.BackColor = Color.Transparent;
            At(total, M, 104, cw, 24);
            total.Text = Total(0, null);

            const int lw = LW;
            var k1 = At(L(T("Şu an", "Now"), Theme.Text(9.5f), Theme.Muted), M, 144, kw, 24);
            status.Font = Theme.Text(10); status.ForeColor = Theme.Fg; status.BackColor = Color.Transparent; status.AutoEllipsis = true; status.UseMnemonic = false;
            At(status, M + kw, 144, lw - kw, 24);
            status.Text = T("Başlıyor…", "Starting…");
            var k2 = At(L(T("Ne işe yarar", "What it's for"), Theme.Text(9.5f), Theme.Muted), M, 168, kw, 24);
            purpose.Font = Theme.Text(10); purpose.ForeColor = Theme.FgSoft; purpose.BackColor = Color.Transparent; purpose.AutoEllipsis = true; purpose.UseMnemonic = false;
            At(purpose, M + kw, 170, lw - kw, 40);
            purpose.Text = Purpose("Başlıyor");
            lastLogged = null;

            page.Controls.Add(At(Caption(T("AYRINTILAR", "DETAILS")), M, 224, lw, 16));
            var frame = new Panel { Location = new Point(S(M), S(248)), Size = new Size(S(lw), S(184)), BackColor = Theme.Line, Padding = new Padding(1) };
            var inner = new Panel { Dock = DockStyle.Fill, BackColor = Theme.Inset, Padding = new Padding(S(12), S(8), S(4), S(8)) };
            log.Multiline = true; log.ReadOnly = true; log.ScrollBars = ScrollBars.Vertical; log.BackColor = Theme.Inset; log.ForeColor = Theme.Muted;
            log.BorderStyle = BorderStyle.None; log.Font = Theme.Mono(9); log.Dock = DockStyle.Fill; log.TabStop = false;
            inner.Controls.Add(log); frame.Controls.Add(inner);
            log.HandleCreated += (s, e) => DarkScroll(log);
            if (log.IsHandleCreated) DarkScroll(log);

            var hint = At(L(T("Büyük dosyalar iniyor; internet hızına göre uzun sürebilir. Bilgisayarı kullanmaya devam edebilirsin.",
                "Large files are downloading; this can take a while depending on your connection. You can keep using your computer."), Theme.Text(8.5f), Theme.Muted), M, 16, cw, 40);
            hint.TextAlign = ContentAlignment.MiddleLeft;
            page.Controls.AddRange(new Control[] { t, bar, total, k1, status, k2, purpose, frame });
            page.Controls.Add(new Label { BackColor = Theme.Line, Location = new Point(S(RX - 16), S(144)), Size = new Size(1, S(288)) });
            page.Controls.Add(At(Caption(T("KURULUM SÜRERKEN KANALA GÖZ AT", "VISIT THE CHANNEL WHILE YOU WAIT")), RX, 144, RW, 16));
            AddCreator(RX, 168, RW);
            AddLinks(RX, 224, RW, 44, 52);
            footer.Controls.Add(hint);
        }

        static bool Has(string s, string a) { return s.IndexOf(a, StringComparison.OrdinalIgnoreCase) >= 0; }

        // kurulum betiginin yazdigi is/dosya adina gore "ne ise yarar" satiri (setup-ai.ps1 ve scripts/ai/manifest.json
        // dosya adlari). Sira onemli: ozelden genele. Bilinmeyen bir sey icin null (onceki satir kalir).
        static string Purpose(string s)
        {
            if (string.IsNullOrEmpty(s)) return null;
            if (Has(s, "altyazı motoru") || Has(s, "subtitle engine")) return T("Paneli Premiere Pro'ya ekler ve konuşmayı yazıya döken altyazı motorunu kurar.", "Adds the panel to Premiere Pro and installs the subtitle engine that turns speech into text.");
            if (Has(s, "Yerel yapay zekâ") || Has(s, "local AI is")) return T("En iyi anları seçen, kapak yazısı, başlık ve açıklama hazırlayan yapay zekâ kuruluyor.", "Installing the AI that picks the best moments and writes thumbnail text, titles and descriptions.");
            // kapak cizen yapay zeka (manifest grubu "paint")
            if (Has(s, "sd-cpp")) return T("Kapak çizen yapay zekâyı ekran kartında çalıştıran program.", "The program that runs the thumbnail AI on your graphics card.");
            if (Has(s, "flux2-klein")) return T("Videonun karesinden yola çıkıp kapak resmini çizen yapay zekâ.", "The AI that paints the thumbnail picture, starting from your video's frame.");
            if (Has(s, "qwen3")) return T("Kapağın nasıl görüneceğini ve yazdığın isteği resim çizen yapay zekâya anlatır.", "Explains the look of the thumbnail and your requests to the AI that paints it.");
            if (Has(s, "yolox")) return T("Karede gerçekten insan var mı diye bakar: kapakta eşya adam sanılmaz, olmayan adam çizilmez.", "Checks whether there really is a person in the frame, so objects are never mistaken for people on covers.");
            if (Has(s, "flux2-vae")) return T("Videonun karesini yapay zekâya okutur, çizilen kapağı görüntüye çevirir.", "Lets the AI read your video's frame and turns what it paints into a picture.");
            if (Has(s, "Kapak çizen yapay zekâ") || Has(s, "Thumbnail AI")) return T("Videonun karesinden uzun video ve Shorts kapakları çizer; hepsi bilgisayarında.", "Paints thumbnails for long videos and Shorts from your video's frames, all on your computer.");
            // metni sese cevirme (manifest grubu "tts")
            if (Has(s, "voxcpm2-ses")) return T("Metni sese çevirirken sesi kayıt kalitesinde üreten parça.", "Produces the recording-quality sound for text to speech.");
            if (Has(s, "voxcpm2") || Has(s, "Metni sese") || Has(s, "Text to speech")) return T("Yazdığın metni hazır bir kadın ya da erkek sesiyle Türkçe okuyan yapay zekâ.", "The AI that reads your text aloud in a ready-made female or male voice.");
            if (Has(s, "VC++") || Has(s, "vc_redist")) return T("Programların çalışması için gereken Microsoft bileşeni.", "A Microsoft component the programs need to run.");
            if (Has(s, "Araçlar") || Has(s, "Tools (")) return T("Kanalını bağlamak ve son başlıklarına bakmak için küçük bir araç.", "A small tool that links your channel and reads its latest titles.");
            if (Has(s, "yt-dlp")) return T("Kanalını bağlamak ve son başlıklarına bakmak için küçük bir araç.", "A small tool that links your channel and reads its latest titles.");
            if (Has(s, "gemma")) return T("Altyazıyı denetleyen, fragman ve Shorts anlarını seçen; kapak yazısı, başlık ve açıklama yazan, Chat Coliez'i konuşturan yerel yapay zekâ.", "The local AI that proofreads subtitles, picks teaser and Shorts moments, writes thumbnail text, titles and descriptions, and powers Chat Coliez.");
            if (Has(s, "onnxruntime") || Has(s, "encoder_turbo")) return T("Konuşmayı ekran kartında dinler; altyazı ve kesim çok daha hızlı başlar.", "Listens to speech on your graphics card, so subtitles and cuts start much sooner.");
            if (Has(s, "llama") || Has(s, "Yazı modeli deneniyor") || Has(s, "Testing the writing model")) return T("Yapay zekâyı ekran kartında, olmazsa işlemcide çalıştırır.", "Runs the AI on your graphics card or CPU.");
            if (Has(s, "whisper") || Has(s, "Konuşma") || Has(s, "speech model")) return T("Konuşmayı yazıya döker; altyazı, kesim ve sansür bunu kullanır.", "Turns speech into text; subtitles, cuts and censoring rely on it.");
            if (Has(s, "Yazı modeli") || Has(s, "Writing model")) return T("Yazıları hazırlayan yerel yapay zekâ (büyük dosya, bir kez iner).", "The local AI that writes your texts (a large file, downloaded once).");
            if (Has(s, "ffmpeg")) return T("Videodan sesi alır ve dosyaları dönüştürür.", "Extracts audio from videos and converts files.");
            if (Has(s, "uv (")) return T("Python'u ve paketlerini kuran küçük yardımcı.", "A small helper that installs Python and its packages.");
            if (Has(s, "Premiere") || Has(s, "Eklenti") || Has(s, "extension")) return T("Coliez Studio panelini Premiere Pro'ya ekler.", "Adds the Coliez Studio panel to Premiere Pro.");
            if (Has(s, "Ayarlar") || Has(s, "Saving settings")) return T("Kurulan her şeyin yerini eklentiye kaydeder.", "Tells the extension where everything was installed.");
            if (Has(s, "Başlıyor")) return T("Gereken parçalar sırayla indirilip kurulacak.", "The required parts will be downloaded and installed one by one.");
            if (s.StartsWith("İndiriliyor") || s.StartsWith("Doğrulanıyor") || s.StartsWith("Kuruluyor"))
                return T("Coliez Studio'nun yerel yapay zekâ özellikleri için gereken bir dosya.", "A file needed by Coliez Studio's local AI features.");
            return null;
        }

        // setup-ai.ps1'in ILERLEME yazilari her dilde Turkce gelir (protokol); Ingilizce arayuzde cevrilir
        static string Lbl(string s)
        {
            if (!Lang.En || s == null) return s;
            string[,] map = { { "İndiriliyor", "Downloading" }, { "Doğrulanıyor", "Verifying" }, { "Kuruluyor", "Installing" },
                              { "Bağlantı bekleniyor", "Waiting for the connection" } };
            for (int i = 0; i < map.GetLength(0); i++)
                if (s.StartsWith(map[i, 0])) return map[i, 1] + s.Substring(map[i, 0].Length);
            if (s == "Başlıyor") return "Starting";
            if (s == "Bitti") return "Done";
            return s;
        }

        static string Total(double frac, string gb)
        {
            var pct = Math.Floor(frac * 100);
            return T("Toplam %" + pct + " tamamlandı", pct + "% complete overall") + (gb != null ? " · " + gb : "");
        }

        // "Ne ise yarar" satirini guncelle; yeni bir indirme/kurulum adimiysa kayda da bir kez yaz
        void ShowPurpose(string label, bool fromProgress)
        {
            var p = Purpose(label);
            if (p == null) return;
            purpose.Text = p;
            if (fromProgress && label != lastLogged && (label.StartsWith("İndiriliyor") || label.StartsWith("Kuruluyor")))
            {
                lastLogged = label;
                log.AppendText("    " + Lbl(label) + "\r\n      " + T("Ne işe yarar: ", "What it's for: ") + p + "\r\n");
            }
        }

        // ilerleme: 1. kisim eklenti + altyazi motoru (0-25%), 2. kisim yerel yapay zeka (25-100%, ADIM n/N ile)
        void InstallAll()
        {
            int code1 = -1, code2 = -1;
            installStart = DateTime.Now; crashed = false; psBlocked = false;
            OpenLog();
            try
            {
                Unpack();
                SetStep(T("Eklenti ve altyazı motoru kuruluyor", "Installing the extension and subtitle engine"), 0.02, null);
                code1 = RunPs(Path.Combine(ext, "scripts", "install.ps1"), "-Panel" + LangArg, Add);
                if (cancelled) return;
                // yer yoksa yapay zeka kismina hic gecilmez (o da yer ister); dogrudan disk sayfasi
                if (code1 == ExitNoSpace || code1 == ExitNoNet) { Ui(() => Finish(false, code1, -1)); return; }
                SetStep(T("Yerel yapay zekâ kuruluyor", "The local AI is being installed"), 0.10, null);
                code2 = RunPs(Path.Combine(ext, "scripts", "setup-ai.ps1"), "-Panel" + LangArg, line => {
                    if (line.StartsWith("ADIM ")) return;
                    var m = Regex.Match(line, @"^ILERLEME (\d+) (\d+) (.*)$");
                    if (m.Success)
                    {
                        double d = double.Parse(m.Groups[1].Value), tt = Math.Max(1, double.Parse(m.Groups[2].Value));
                        string gb = (d / 1073741824).ToString("0.0") + " / " + (tt / 1073741824).ToString("0.0") + " GB";
                        SetStep(m.Groups[3].Value, 0.10 + 0.90 * d / tt, gb);
                        return;
                    }
                    Add(line);
                });
            }
            catch (Exception ex) { crashed = true; Add(T("HATA: ", "ERROR: ") + ex.Message); WriteLog("EXCEPTION " + ex); }
            if (cancelled) { CloseLog(); return; }
            bool ok = code1 == 0 && code2 == 0;
            Ui(() => Finish(ok, code1, code2));
        }

        // genel ilerleme 0-1: ilk %10 eklenti + altyazi motoru, kalan %90 indirilen/kurulan baytlara gore
        void SetStep(string text, double frac, string gb)
        {
            Ui(() => {
                if (text != null) { status.Text = Lbl(text); ShowPurpose(text, true); }
                bar.Value = Math.Max(bar.Value, frac);
                total.Text = Total(bar.Value, gb);
            });
        }

        void Add(string line)
        {
            if (line == null) return;
            var m = Regex.Match(line, @"^\s*•\s*(.+)$");
            Ui(() => {
                if (m.Success) status.Text = m.Groups[1].Value;
                log.AppendText(line + "\r\n");
                if (m.Success)
                {
                    var p = Purpose(m.Groups[1].Value);
                    if (p != null) { purpose.Text = p; log.AppendText("      " + T("Ne işe yarar: ", "What it's for: ") + p + "\r\n"); }
                }
            });
        }

        // ---------------------------------------------------------------- 3) bitti
        void Finish(bool ok, int c1, int c2)
        {
            busy = false;
            if (ok) bar.Value = 1;
            WriteLog(ok ? "SONUC: tamam" : "SONUC: eksik (install " + c1 + ", ai " + c2 + ")");
            CloseLog();
            ClearPages(2);
            const int cw = LW;
            if (ok) BuildThanks(cw); else BuildFailure(cw, c1, c2);

            ColumnRule();
            AddCreator(RX, 28, RW);
            page.Controls.Add(At(L(ok ? T("Beğendiysen kanala abone olman ya da küçük bir destek, yenilerini yapmam için bana çok güç verir.",
                                          "If you like it, a subscribe or a little support keeps me going and helps me make more.")
                                      : T("Takıldığın yerde Discord'dan yazabilirsin; birlikte çözeriz.",
                                          "If you get stuck, message me on Discord and we'll sort it out together."),
                Theme.Text(9.5f), Theme.FgSoft), RX, 84, RW, 56));
            AddLinks(RX, ok ? 156 : 132, RW, 44, 52);

            // basarida tek birincil dugme "Bitti": kendiliginden kapanmaz, Enter da bu dugmeye basar
            var close = new FlatButton(ok ? T("Bitti", "Done") : T("Kapat", "Close"), true) { Location = new Point(S(W - M - 136), S(16)) };
            close.Click += (s, e) => Close();
            footer.Controls.Add(close);
            if (ok)
            {
                var v = At(L(T("Coliez Studio ", "Coliez Studio ") + Version + T(" bu bilgisayara kuruldu.", " is installed on this computer."),
                    Theme.Text(8.5f), Theme.Muted), M, 16, W - 2 * M - 136 - 24, 40);
                v.TextAlign = ContentAlignment.MiddleLeft;
                footer.Controls.Add(v);
            }
            else
            {
                var again = new FlatButton(T("Tekrar dene", "Try again"), false) { Location = new Point(S(W - M - 136 - 8 - 136), S(16)) };
                again.Click += (s, e) => StartInstall();
                footer.Controls.Add(again);
            }
            AcceptButton = close;
            close.Focus();
            // once unutulur: silme yarida kalirsa "Tekrar dene" eksik klasorle degil yeniden acilan paketle surer
            ext = null;
            try { Directory.Delete(work, true); work = null; } catch { }
        }

        // tesekkur paneli: buyuk "Tesekkurler!", Coliez imzali kisa not, altinda numarali siradaki adimlar
        void BuildThanks(int cw)
        {
            var mark = new ResultMark(true) { Location = new Point(S(M), S(34)), Size = new Size(S(40), S(40)) };
            var t = At(L(T("Teşekkürler!", "Thank you!"), Theme.Display(26), Theme.Fg), M + 40 + 14, 22, cw - 56, 56);
            t.TextAlign = ContentAlignment.MiddleLeft;
            var msg = At(L(T("Coliez Studio'yu kurduğun için teşekkürler. Umarım sana bol bol zaman kazandırır, videoların da hep güzel olur.",
                             "Thank you for installing Coliez Studio. I hope it saves you plenty of time and helps you make great videos."),
                Theme.Text(10.5f), Theme.FgSoft), M, 92, cw, 48);
            var sign = At(L("— Coliez", Theme.Semi(10.5f), Theme.AccentHi), M, 142, cw, 24);
            page.Controls.AddRange(new Control[] { mark, t, msg, sign });
            page.Controls.Add(Rule(M, 182, cw));

            page.Controls.Add(At(Caption(T("SIRADAKİ ADIMLAR", "NEXT STEPS")), M, 198, cw, 16));
            string[] items = {
                T("Premiere Pro'yu aç (açıksa kapatıp yeniden aç).", "Open Premiere Pro (restart it if it's already open)."),
                T("Pencere > Uzantılar > Coliez Studio", "Window > Extensions > Coliez Studio"),
                T("Kanal sekmesinde kanalını bağla.", "Connect your channel in the Channel tab."),
                T("Videonu timeline'a koy, \"Hepsini yap\"a bas.", "Put your video on the timeline and press \"Do everything\"."),
            };
            for (int i = 0; i < items.Length; i++)
            {
                int y = 224 + i * 40;
                page.Controls.Add(new Badge((i + 1).ToString()) { Location = new Point(S(M), S(y)), Size = new Size(S(24), S(24)) });
                var l = At(L(items[i], i == 1 ? Theme.Semi(10) : Theme.Text(10), i == 1 ? Theme.Fg : Theme.FgSoft), M + 40, y, cw - 40, 24);
                l.TextAlign = ContentAlignment.MiddleLeft;
                page.Controls.Add(l);
            }
            // ekran karti surumu bu bilgisayarda calismadi: her sey islemcide calisir (daha yavas), kullanici bilsin
            // kapak cizen yapay zeka kurulmadiysa kurulum yine basarilidir; tek cumleyle nedeni soylenir
            string st = ReadStatus("ai_status.json"), paint = JsonStr(st, "paint"), extra = null;
            if (JsonStr(st, "gpu_fallback") == "true")
                extra = T("Ekran kartı yapay zekâda kullanılamadı: işlemcide, daha yavaş çalışacak ve kapaklar videodaki kareyle hazırlanacak. Sürücüyü güncelleyip kurulumu tekrar çalıştırırsan yeniden denenir.",
                          "The graphics card couldn't be used for the AI: it will run on the CPU (slower) and thumbnails will use the video frame itself. Update the driver and run the setup again to retry.");
            else if (paint == "space")
                extra = T("Diskte yer yetmediği için kapak çizen yapay zekâ kurulmadı; kapaklar videodaki kareyle hazırlanır. Yer açıp kurulumu tekrar çalıştırırsan eklenir.",
                          "The thumbnail AI wasn't installed because there wasn't enough disk space; thumbnails will use the video frame itself. Free up space and run the setup again to add it.");
            else if (paint == "net" || paint == "failed")
                extra = T("Kapak çizen yapay zekâ kurulamadı; kapaklar videodaki kareyle hazırlanır. Kurulumu tekrar çalıştırırsan yalnızca eksik kalan iner.",
                          "The thumbnail AI couldn't be installed; thumbnails will use the video frame itself. Run the setup again and only the missing part is downloaded.");
            else if (JsonStr(st, "tts") == "space" || JsonStr(st, "tts") == "net" || JsonStr(st, "tts") == "failed")
                extra = T("Metni sese çevirme kurulamadı; diğer her şey hazır. En az 5 GB boş yer ve internet varken kurulumu tekrar çalıştırırsan yalnızca eksik kalan iner.",
                          "Text to speech couldn't be installed; everything else is ready. Run the setup again with at least 5 GB free and an internet connection, and only the missing part is downloaded.");
            if (extra != null) page.Controls.Add(At(L(extra, Theme.Text(9.5f), Theme.Warn), M, 384, cw, 56));
            else if (paint == "card")
                page.Controls.Add(At(L(T("Kapaklar videodaki kareyle hazırlanacak; kapak çizen yapay zekâ en az 4 GB bellekli ayrı bir ekran kartı ister.",
                                         "Thumbnails will use the video frame itself; the AI that paints them needs a dedicated graphics card with at least 4 GB of memory."),
                    Theme.Text(9.5f), Theme.Muted), M, 384, cw, 56));
        }

        void BuildFailure(int cw, int c1, int c2)
        {
            bool noSpace = c1 == ExitNoSpace || c2 == ExitNoSpace, noNet = c1 == ExitNoNet || c2 == ExitNoNet, noCurl = c2 == ExitNoCurl;
            // 0/1 disinda bir kod (ya da exe icinde hata): betik beklenmedik sekilde durdu
            bool blocked = psBlocked && !noSpace && !noNet && !noCurl;
            bool crash = !blocked && !noSpace && !noNet && !noCurl && (crashed || (c1 != 0 && c1 != 1) || (c2 != 0 && c2 != 1 && c2 != -1));
            string ai = ReadStatus("ai_status.json"), rt = ReadStatus("status.json");
            var probs = new List<string>();
            foreach (var x in JsonList(rt, "problems")) if (!probs.Contains(x)) probs.Add(x);
            foreach (var x in JsonList(ai, "problems")) if (!probs.Contains(x)) probs.Add(x);
            string vc = JsonStr(ai, "vc_reason");

            string title, sub, body;
            if (noSpace) { title = T("Diskte yer yetmedi", "Not enough disk space"); sub = T("Kurulumun sürmesi için daha fazla boş yer gerekiyor.", "The setup needs more free space to continue.");
                body = T("Kayıtta adı geçen sürücüde yer aç (geri dönüşüm kutusunu boşalt, gereksiz dosyaları sil), sonra Tekrar dene'ye bas: kaldığı yerden devam eder.",
                         "Free up space on the drive named in the log (empty the Recycle Bin, delete files you don't need), then press Try again: it picks up where it left off."); }
            else if (noNet) { title = T("İnternete bağlanılamadı", "Couldn't connect to the internet"); sub = T("İndirme sunucularına ulaşılamadı.", "The download servers couldn't be reached.");
                body = T("Bağlantını kontrol edip Tekrar dene'ye bas. Okul/iş ağı (proxy) ya da antivirüs engelliyorsa antivirüste powershell.exe ve curl.exe'ye izin ver ya da başka bir ağda dene.",
                         "Check your connection and press Try again. If a school/work network (proxy) or an antivirus is blocking it, allow powershell.exe and curl.exe in the antivirus or try another network."); }
            else if (noCurl) { title = T("Windows indirme aracı yok", "Windows download tool missing"); sub = T("curl.exe bulunamadı (Windows 10 1803 veya daha yenisi gerekir).", "curl.exe was not found (Windows 10 1803 or newer is required).");
                body = T("Windows Update ile Windows'u güncelleyip Tekrar dene'ye bas.", "Update Windows with Windows Update, then press Try again."); }
            else if (blocked) { title = T("Windows güvenlik ayarı kurulumu engelledi", "A Windows security setting blocked the setup");
                sub = T("PowerShell betiklerinin çalışmasına izin verilmiyor.", "PowerShell scripts are not allowed to run.");
                body = T("Bu bilgisayarda bir güvenlik politikası (şirket/okul yönetimi, AppLocker ya da antivirüs) kurulum betiklerini durduruyor. Kendi bilgisayarındaysan antivirüste bu kuruluma izin verip tekrar dene; iş/okul bilgisayarındaysan BT yöneticisine sor.",
                         "A security policy on this PC (company/school management, AppLocker or an antivirus) is stopping the setup scripts. On your own PC, allow this setup in your antivirus and try again; on a work/school PC, ask your IT administrator."); }
            else if (crash) { title = T("Kurulum beklenmedik şekilde durdu", "The setup stopped unexpectedly"); sub = T("Bir hata kurulumu yarıda kesti.", "An error interrupted the setup.");
                body = T("Tekrar dene'ye bas; kaldığı yerden devam eder. Yine olursa aşağıdaki kayıt dosyasını Discord'dan gönder, birlikte bakalım.",
                         "Press Try again; it picks up where it left off. If it happens again, send the log file below on Discord and we'll look at it together."); }
            else { title = T("Kurulum eksiklerle bitti", "Setup finished with problems"); sub = T("Bazı parçalar kurulamadı.", "Some parts couldn't be installed.");
                body = probs.Contains("vcredist") && vc == "declined"
                    ? T("Windows izin penceresinde \"Hayır\" dendi, bu yüzden Microsoft VC++ kurulmadı. Tekrar dene'ye bas ve izin penceresinde \"Evet\" de.",
                        "\"No\" was chosen in the Windows permission prompt, so Microsoft VC++ wasn't installed. Press Try again and choose \"Yes\" in the prompt.")
                    : probs.Contains("vcredist") && vc == "busy"
                    ? T("Windows başka bir kurulumla meşgul (Windows Update vb.). O bitince Tekrar dene'ye bas.", "Windows is busy with another installation (Windows Update etc.). Press Try again once it finishes.")
                    : T("Tekrar dene'ye bas: kaldığı yerden devam eder, inmiş dosyaları tekrar indirmez.", "Press Try again: it picks up where it left off and won't download finished files again."); }

            var mark = new ResultMark(false) { Location = new Point(S(M), S(32)), Size = new Size(S(40), S(40)) };
            var t = At(L(title, Theme.Display(18), Theme.Fg), M + 40 + 14, 26, cw - 56, 36);
            var sb = At(L(sub, Theme.Text(10), Theme.FgSoft), M + 40 + 16, 60, cw - 56, 24);
            page.Controls.AddRange(new Control[] { mark, t, sb });
            page.Controls.Add(Rule(M, 100, cw));
            page.Controls.Add(At(L(body, Theme.Text(10), Theme.FgSoft), M, 116, cw, 64));
            int y = 192;
            if (probs.Count > 0 && !noSpace && !noNet && !noCurl)
            {
                page.Controls.Add(At(Caption(T("EKSİK PARÇALAR", "MISSING PARTS")), M, y, cw, 16)); y += 22;
                int shown = 0;
                foreach (var id in probs)
                {
                    if (shown == 5) { page.Controls.Add(At(L(T("ve ", "and ") + (probs.Count - 5) + T(" parça daha (kayıtta)", " more (see the log)"), Theme.Text(9.5f), Theme.Muted), M + 16, y, cw - 16, 20)); y += 22; break; }
                    page.Controls.Add(At(L("•  " + ProblemName(id), Theme.Text(9.5f), Theme.Fg), M + 8, y, cw - 8, 20));
                    y += 22; shown++;
                }
                y += 8;
            }
            // kayit dosyasi yalnizca gercekten yazildiysa gosterilir
            if (File.Exists(LogPath))
            {
                page.Controls.Add(At(Caption(T("KURULUM KAYDI", "SETUP LOG")), M, y, cw, 16));
                var path = At(L(LogPath, Theme.Mono(9.5f), Theme.Fg), M, y + 22, cw, 36);
                path.AutoEllipsis = true;
                path.BackColor = Theme.Surface; path.Padding = new Padding(S(12), 0, 0, 0); path.TextAlign = ContentAlignment.MiddleLeft;
                page.Controls.Add(path);
            }
        }

        // ---------------------------------------------------------------- yardimcilar
        // Windows araclari yalnizca System32'den (Indirilenler klasorune birakilmis sahte powershell/taskkill calismasin)
        static readonly string PsExe = Path.Combine(Environment.SystemDirectory, @"WindowsPowerShell\v1.0\powershell.exe");
        static readonly string TaskkillExe = Path.Combine(Environment.SystemDirectory, "taskkill.exe");
        // her calistirmada rastgele adli gecici klasor (onceden hazirlanmis bir klasor kullanilamasin)
        static readonly string WorkDir = Path.Combine(Path.GetTempPath(), "ColiezStudioSetup-" + Guid.NewGuid().ToString("N"));
        static void DeleteTree(string dir)
        {
            try { if ((File.GetAttributes(dir) & FileAttributes.ReparsePoint) == 0) Directory.Delete(dir, true); } catch { }
        }
        public static void DropWork()
        {
            var c = proc;
            try { if (c != null && !c.HasExited) KillTree(c.Id); } catch { }   // sistem denetimi hala calisiyorsa dosyalari tutar
            for (int i = 0; i < 15 && Directory.Exists(WorkDir); i++) { DeleteTree(WorkDir); if (Directory.Exists(WorkDir)) Thread.Sleep(200); }
        }
        // onceki kurulumlardan (elektrik kesintisi, gorev yoneticisinden kapatma) kalan paket klasorleri
        public static void DropOldWork()
        {
            try
            {
                foreach (var d in Directory.GetDirectories(Path.GetTempPath(), "ColiezStudioSetup-*"))
                    if (Regex.IsMatch(Path.GetFileName(d), "^ColiezStudioSetup-([0-9a-f]{32}|[0-9]+)$") && (DateTime.UtcNow - Directory.GetLastWriteTimeUtc(d)).TotalHours > 24) DeleteTree(d);
            }
            catch { }
        }
        // guncelleme imzasinin ortak anahtari (scripts/update-extension.ps1 ile ayni; gizli anahtar cevrimdisi)
        static readonly string[] UpdatePubKeys = {
            "<RSAKeyValue><Modulus>wFSEQfJuV3oAG39PpdLpooy4n0ZUKmBTXx4JTObeWVuDNhonzdWrIlFUhd4rTw6nUc6iLfC8Cl1AsqqF86xk2c98k6eWr/URnKTdiMTWx3TSAtBOwaJiOxpl0KCXtLCCQzB+0iDEKLonBYam9XtWZdkqlyJZce1HNca1Scmn2m+79qIryvl1Jue7pZ1zO+yhp67gTdoKDYdDyphsJuh0vyh4zg3nlKe+gDW+v0PwBBrxSD9dNnUkeWi97KXa21RemFKF2E1BO26puxTkUtvjKy8EwU5rb1Wt9LziVLFvggBwg2RAuVwL4yl350VuJcHLKM0R0y72PjvLq15m+Qx/1Rg61P3yMX1NYlpElrDdxrpmse7CqnbOk9ovUUW0N8y8Gy36STyroIVbPRsd4VH5e1yvrtZ1rq+x++NDudnCet1OeIUf0aC2I7ahga3nvCquUaQOQhj8ILRN2rsZsGglaw0Fk5zr32EWEAH1pTm733kHNb3Q/dnIWrHiza5o21Tr</Modulus><Exponent>AQAB</Exponent></RSAKeyValue>",
            "<RSAKeyValue><Modulus>qjF1pnqxMBbakAlvocA1qmus04M7CTudNWkjTUJ8ZkecDVPwvaw2DBV8SytZVvVzVK31/FRkN9uiezfCXCDvtASbKatNj5jSn3U4i6Jnj1SLKBwzjkUp0KY2j6DdSYA2xiy2OEcJODJGsmGaohh2g7e+bqRB/14kXfP0DyXpZtb6Fhyzp8vi1Q2fcCCcyra59dpwRMCeUnDKpCtO1c8FvTSlgJfrUNb65+NS4L6oHONt/iFu+pNvcrSz/j8Mqt6pgsp02Gnzjk259WV41SPqsAHJJXpXE8y2i1N+R0zD69r387qN1PxP1kyddv3ERJxoUG1RdOM9VD4bUpIyBrpP51JLJF1VRJsmwKWCHAvOxGTJwzBj5bjrvTxQTdjfLpeHxGtweIbwfxxkDI24XfotQsi0oigSEPLMIsTwhoTbQE/wVZiKygEOKrU6znvFHxykRJxnvZ5wEjIQ1XOieWY0H7I70Vdn4FovAy4WsRSMgO0SWiYwIpy8BNQgkbYzgsyt</Modulus><Exponent>AQAB</Exponent></RSAKeyValue>" };
        static bool packageVerified;

        // gomulu eklenti paketi, release.py'nin imzaladigi version.json'daki SHA256 ile ayni mi (imza dogrulanarak)
        internal static void VerifyPackage()
        {
            if (packageVerified) return;
            var asm = Assembly.GetExecutingAssembly();
            string vj;
            using (var s = asm.GetManifestResourceStream("version.json"))
            {
#if PREVIEW
                if (s == null) { packageVerified = true; return; }
#endif
                if (s == null) throw new Exception(T("Kurulum paketi imzasız (version.json yok).", "The setup package is unsigned (version.json is missing)."));
                using (var rd = new StreamReader(s, Encoding.UTF8)) vj = rd.ReadToEnd();
            }
            var mp = Regex.Match(vj, "\"payload\"\\s*:\\s*\"([A-Za-z0-9+/=]+)\"");
            var ms = Regex.Match(vj, "\"sig\"\\s*:\\s*\"([A-Za-z0-9+/=]+)\"");
            if (!mp.Success || !ms.Success) throw new Exception(T("Kurulum paketi imzasız.", "The setup package is unsigned."));
            byte[] payload = Convert.FromBase64String(mp.Groups[1].Value), sig = Convert.FromBase64String(ms.Groups[1].Value);
            bool ok = false;
            // asil ya da yedek anahtar (asil gizli anahtar kaybolursa yedekle imzalanir)
            foreach (var pk in UpdatePubKeys)
            {
                using (var rsa = new RSACryptoServiceProvider())
                {
                    rsa.PersistKeyInCsp = false;
                    rsa.FromXmlString(pk);
                    if (rsa.VerifyData(payload, sig, HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1)) { ok = true; break; }
                }
            }
            if (!ok) throw new Exception(T("Kurulum paketinin imzası geçersiz: dosya değiştirilmiş olabilir. Kurulumu yalnızca resmi GitHub sayfasından indir.",
                                           "The setup package signature is invalid: the file may have been modified. Download the setup only from the official GitHub page."));
            var mh = Regex.Match(Encoding.UTF8.GetString(payload), "\"ColiezAutoCut\\.zip\"\\s*:\\s*\"([0-9a-f]{64})\"");
            if (!mh.Success) throw new Exception(T("Kurulum paketi imzasız.", "The setup package is unsigned."));
            string got;
            using (var s = asm.GetManifestResourceStream("ColiezAutoCut.zip"))
            using (var sha = SHA256.Create())
            {
                if (s == null) throw new Exception(T("Kurulum paketi bozuk (eklenti paketi yok).", "The setup package is damaged (the extension package is missing)."));
                got = BitConverter.ToString(sha.ComputeHash(s)).Replace("-", "").ToLowerInvariant();
            }
            if (got != mh.Groups[1].Value) throw new Exception(T("Kurulum paketi bozuk ya da değiştirilmiş (özet uyuşmuyor). Kurulumu resmi GitHub sayfasından yeniden indir.",
                                                                  "The setup package is damaged or modified (checksum mismatch). Download the setup again from the official GitHub page."));
            packageVerified = true;
        }
        // plan icin hizli yol: 116 MB'lik paketin tamamini acmak yerine yalnizca betikleri
        // (scripts/ ve CSXS/) dogrudan gomulu akistan cikarir; tam paket kurulumda acilir
        void UnpackScripts()
        {
            if (ext != null && Directory.Exists(ext)) return;
            VerifyPackage();
            var dir = WorkDir;
            if (Directory.Exists(dir)) Directory.Delete(dir, true);
            var root = Path.Combine(dir, "ColiezAutoCut");
            using (var s = Assembly.GetExecutingAssembly().GetManifestResourceStream("ColiezAutoCut.zip"))
            {
                if (s == null) throw new Exception(T("Kurulum paketi bozuk (eklenti paketi yok).", "The setup package is damaged (the extension package is missing)."));
                using (var z = new ZipArchive(s, ZipArchiveMode.Read))
                {
                    // zip tek klasorle geldiyse (ColiezAutoCut/...) o oneki at
                    string pre = "";
                    foreach (var e in z.Entries)
                    {
                        var n = e.FullName.Replace('\\', '/');
                        if (n.EndsWith("/CSXS/manifest.xml") && n.IndexOf('/') == n.Length - "/CSXS/manifest.xml".Length)
                            pre = n.Substring(0, n.Length - "CSXS/manifest.xml".Length);
                    }
                    var full = Path.GetFullPath(root) + Path.DirectorySeparatorChar;
                    foreach (var e in z.Entries)
                    {
                        var n = e.FullName.Replace('\\', '/');
                        if (!n.StartsWith(pre)) continue;
                        n = n.Substring(pre.Length);
                        if (!(n.StartsWith("scripts/") || n.StartsWith("CSXS/")) || n.EndsWith("/")) continue;
                        var dest = Path.GetFullPath(Path.Combine(root, n));
                        if (!dest.StartsWith(full, StringComparison.OrdinalIgnoreCase)) continue; // zip-slip korumasi
                        Directory.CreateDirectory(Path.GetDirectoryName(dest));
                        e.ExtractToFile(dest, true);
                    }
                }
            }
            if (!File.Exists(Path.Combine(root, "scripts", "setup-ai.ps1"))) throw new Exception(T("Kurulum paketi bozuk (betikler yok).", "The setup package is damaged (the scripts are missing)."));
            work = dir; ext = root; unpackedFull = false;
        }

        void Unpack()
        {
            if (ext != null && Directory.Exists(ext) && unpackedFull) return;
            VerifyPackage();
            work = WorkDir;
            if (Directory.Exists(work)) Directory.Delete(work, true);
            Directory.CreateDirectory(work);
            var zip = Path.Combine(work, "ColiezAutoCut.zip");
            using (var s = Assembly.GetExecutingAssembly().GetManifestResourceStream("ColiezAutoCut.zip"))
            {
                if (s == null) throw new Exception(T("Kurulum paketi bozuk (eklenti paketi yok).", "The setup package is damaged (the extension package is missing)."));
                using (var f = File.Create(zip)) s.CopyTo(f);
            }
            ext = Path.Combine(work, "ColiezAutoCut");
            ZipFile.ExtractToDirectory(zip, ext);
            // zip tek klasorle geldiyse icine gir
            if (!File.Exists(Path.Combine(ext, "CSXS", "manifest.xml")))
            {
                var dirs = Directory.GetDirectories(ext);
                if (dirs.Length == 1 && File.Exists(Path.Combine(dirs[0], "CSXS", "manifest.xml"))) ext = dirs[0];
            }
            unpackedFull = true;
        }

        void OpenLog()
        {
            try
            {
                Directory.CreateDirectory(Path.GetDirectoryName(LogPath));
                var fs = new FileStream(LogPath, FileMode.Create, FileAccess.Write, FileShare.ReadWrite);
                lock (logLock) { logw = new StreamWriter(fs, new UTF8Encoding(true)) { AutoFlush = true }; }
                WriteLog("Coliez Studio " + Version + " " + DateTime.Now.ToString("s") + " " + Environment.OSVersion + (Lang.En ? " en" : " tr"));
            }
            catch { logw = null; }   // kayit yazilamazsa kurulum yine surer
        }
        void WriteLog(string text)
        {
            lock (logLock) { try { if (logw != null) logw.WriteLine(DateTime.Now.ToString("HH:mm:ss") + "  " + text); } catch { } }
        }
        // ilerleme satirlari (yarim saniyede bir) kayda yalnizca yazisi degisince girer
        void LogLine(string line)
        {
            if (line.IndexOf("PSSecurityException", StringComparison.OrdinalIgnoreCase) >= 0 || line.IndexOf("ConstrainedLanguage", StringComparison.OrdinalIgnoreCase) >= 0
                || line.IndexOf("UnauthorizedAccess", StringComparison.Ordinal) >= 0 || line.IndexOf("is not digitally signed", StringComparison.OrdinalIgnoreCase) >= 0)
                psBlocked = true;
            var m = Regex.Match(line, @"^ILERLEME \d+ \d+ (.*)$");
            if (m.Success) { if (m.Groups[1].Value == lastProgLabel) return; lastProgLabel = m.Groups[1].Value; }
            WriteLog(line);
        }
        void CloseLog()
        {
            lock (logLock) { try { if (logw != null) logw.Dispose(); } catch { } logw = null; }
        }

        // betiklerin bu kurulumda yazdigi durum dosyasi (runtime\ai_status.json / status.json); eskiyse yok sayilir
#if PREVIEW
        static string PreviewStatus;
#endif
        string ReadStatus(string name)
        {
#if PREVIEW
            if (PreviewStatus != null) return PreviewStatus;
#endif
            try
            {
                var f = Path.Combine(RuntimeDir, name);
                if (!File.Exists(f) || File.GetLastWriteTime(f) < installStart.AddSeconds(-5)) return null;
                return File.ReadAllText(f, Encoding.UTF8);
            }
            catch { return null; }
        }
        static List<string> JsonList(string json, string key)
        {
            var r = new List<string>();
            if (json == null) return r;
            var m = Regex.Match(json, "\"" + key + "\"\\s*:\\s*(\\[(.*?)\\]|\"([^\"]*)\")", RegexOptions.Singleline);
            if (!m.Success) return r;
            if (m.Groups[3].Success && m.Groups[3].Value != "") { r.Add(m.Groups[3].Value); return r; }
            foreach (Match x in Regex.Matches(m.Groups[2].Value, "\"([^\"]+)\"")) r.Add(x.Groups[1].Value);
            return r;
        }
        static string JsonStr(string json, string key)
        {
            if (json == null) return "";
            var m = Regex.Match(json, "\"" + key + "\"\\s*:\\s*(\"([^\"]*)\"|true|false)");
            return m.Success ? (m.Groups[2].Success && m.Groups[2].Value != "" ? m.Groups[2].Value : m.Groups[1].Value) : "";
        }
        // eksik parcanin kullaniciya gosterilen adi
        static string ProblemName(string id)
        {
            switch (id)
            {
                case "vcredist": return T("Microsoft VC++ çalışma zamanı", "Microsoft VC++ runtime");
                case "llama": return T("Yapay zekâ çalıştırıcısı", "AI runner");
                case "llm-model": return T("Yazı modeli (dosya açılamadı)", "Writing model (file could not be opened)");
                case "models": return T("Altyazı konuşma modelleri", "Subtitle speech models");
                case "faster-whisper": return T("Altyazı motoru", "Subtitle engine");
                case "ffmpeg": return T("ffmpeg (video ve ses işleme)", "ffmpeg (video and audio processing)");
                case "CEP": return T("Premiere eklenti izni", "Premiere extension permission");
                default: return T("İndirilemeyen dosya: ", "File not downloaded: ") + id;
            }
        }

        int RunPs(string script, string args, Action<string> onLine)
        {
            var psi = new ProcessStartInfo(PsExe,
                "-NoProfile -NonInteractive -ExecutionPolicy Bypass -File \"" + script + "\" " + args)
            {
                UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true,
                StandardOutputEncoding = Encoding.UTF8, StandardErrorEncoding = Encoding.UTF8,
                WorkingDirectory = Path.GetDirectoryName(script)
            };
            // kurulum dosyası taşınabilir yedek klasöründeyse (ya da klasör yanındaysa) parçalar oradan alınır
            var here = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\');
            foreach (var d in new[] { here, Path.Combine(here, "Coliez Studio Yedek") })
                if (File.Exists(Path.Combine(d, "yedek.json"))) { psi.EnvironmentVariables["COLIEZ_YEDEK"] = d; break; }
            using (var p = new Process { StartInfo = psi })
            {
                p.OutputDataReceived += (s, e) => { if (e.Data != null) { LogLine(e.Data); onLine(e.Data); } };
                p.ErrorDataReceived += (s, e) => { if (!string.IsNullOrWhiteSpace(e.Data)) { LogLine(e.Data); onLine(e.Data); } };
                WriteLog("> " + Path.GetFileName(script) + " " + args);
                p.Start(); proc = p;
                p.BeginOutputReadLine(); p.BeginErrorReadLine();
                p.WaitForExit();
                proc = null;
                WriteLog("< " + Path.GetFileName(script) + " exit " + p.ExitCode);
                return p.ExitCode;
            }
        }

        static void KillTree(int pid)
        {
            try { Process.Start(new ProcessStartInfo(TaskkillExe, "/T /F /PID " + pid) { CreateNoWindow = true, UseShellExecute = false }).WaitForExit(5000); } catch { }
        }

#if PREVIEW
        public static DateTime PlanAt = DateTime.MinValue;
        // yalnizca tasarim onizlemesi (build.ps1 bunu derlemez): kurulumu baslatmadan sayfalari gosterir
        public void Preview(string which)
        {
            if (which == "plan") { ShowPlan("{\"paket\":\"vulkan\",\"kart\":\"AMD Radeon RX 7600\",\"indirme_gb\":\"14.3\",\"disk_gb\":\"21.5\",\"surucu\":\"C\",\"bos_gb\":\"212.5\"}"); return; }
            if (which == "zayif") { ShowPlan("{\"paket\":\"cpu\",\"kart\":\"Intel(R) UHD Graphics 620\",\"indirme_gb\":\"8.1\",\"disk_gb\":\"15.2\",\"surucu\":\"C\",\"bos_gb\":\"212.5\",\"ram_gb\":\"7.9\",\"zayif\":true}"); return; }
            if (which == "yer") { ShowPlan("{\"paket\":\"vulkan\",\"kart\":\"NVIDIA GeForce RTX 3060\",\"indirme_gb\":\"8.1\",\"disk_gb\":\"15.2\",\"surucu\":\"C\",\"bos_gb\":\"7.1\"}"); return; }
            if (which == "kurulum")
            {
                BuildInstallPage();
                Add(T("Coliez Studio kuruluyor...", "Installing Coliez Studio...")); Add(T("  • Eklenti dosyaları kopyalandı", "  • Extension files copied")); Add(T("  • Altyazı motoru (faster-whisper) hazır", "  • Subtitle engine (faster-whisper) ready"));
                Add(T("  • Microsoft VC++ çalışma zamanı hazır", "  • Microsoft VC++ runtime ready")); Add(T("  • Araçlar (yt-dlp) hazır", "  • Tools (yt-dlp) ready")); Add(T("  • Yazı modeli (büyük dosya)", "  • Writing model (large file)"));
                SetStep("İndiriliyor: gemma-4-12b-it-UD-IQ3_XXS.gguf (4425 MB)", 0.47, "2.1 / 4.4 GB");
                return;
            }
            if (which == "bitti") Finish(true, 0, 0);
            if (which == "hata") Finish(false, 0, 1);
            if (which == "disk") Finish(false, 3, -1);
            if (which == "internet") Finish(false, 5, -1);
            if (which == "cokme") { crashed = true; Finish(false, 0, -1); }
            if (which == "eksik") { PreviewStatus = "{\"problems\": [\"vcredist\", \"llama\", \"gemma-4-12b\"], \"vc_reason\": \"declined\"}"; Finish(false, 0, 1); }
            if (which == "gpusuz") { PreviewStatus = "{\"gpu_fallback\": true, \"problems\": []}"; Finish(true, 0, 0); }
            if (which == "kapaksiz") { PreviewStatus = "{\"paint\": \"failed\", \"problems\": []}"; Finish(true, 0, 0); }
        }
#endif
    }

    static class Program
    {
        [STAThread]
        static void Main(string[] args)
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Lang.En = System.Globalization.CultureInfo.CurrentUICulture.TwoLetterISOLanguageName != "tr";
            var rest = new List<string>();
            foreach (var a in args)
            {
                if (a.StartsWith("/lang:", StringComparison.OrdinalIgnoreCase)) Lang.En = !a.Substring(6).Equals("tr", StringComparison.OrdinalIgnoreCase);
                else rest.Add(a);
            }
            args = rest.ToArray();
#if PREVIEW
            // yalnizca test: gomulu paketin imza dogrulamasi (pencere acmaz)
            if (args.Length > 1 && args[0] == "dogrula")
            {
                try { MainForm.VerifyPackage(); File.WriteAllText(args[1], "OK"); }
                catch (Exception ex) { File.WriteAllText(args[1], "FAIL " + ex.Message); }
                return;
            }
#endif
            System.Threading.ThreadPool.QueueUserWorkItem(x => MainForm.DropOldWork());
            var f = new MainForm();
#if PREVIEW
            if (args.Length > 1 && args[0] == "olc")
            {
                // olcum: pencerenin ilk gorundugu an ve plan (ekran karti/disk) bilgisinin geldigi an, surec baslangicindan ms
                string outp = args[1]; var st = Process.GetCurrentProcess().StartTime; double shown = -1;
                f.StartPosition = FormStartPosition.Manual; f.Location = new Point(-4000, 100); f.ShowInTaskbar = false;
                f.Shown += (s, e) => {
                    shown = (DateTime.Now - st).TotalMilliseconds;
                    var t = new System.Windows.Forms.Timer { Interval = 50 };
                    t.Tick += (s2, e2) => {
                        if (MainForm.PlanAt == DateTime.MinValue && (DateTime.Now - st).TotalSeconds < 120) return;
                        t.Stop();
                        File.WriteAllText(outp, "shown_ms=" + Math.Round(shown) + " plan_ms=" + Math.Round((MainForm.PlanAt - st).TotalMilliseconds));
                        Environment.Exit(0);
                    };
                    t.Start();
                };
            }
            else if (args.Length > 0)
            {
                string w = args[0], png = args.Length > 1 ? args[1] : null;
                int wait = args.Length > 2 ? int.Parse(args[2]) : 1500;
                if (png != null) { f.StartPosition = FormStartPosition.Manual; f.Location = new Point(-4000, 100); f.ShowInTaskbar = false; }
                f.Shown += (s, e) => {
                    var t = new System.Windows.Forms.Timer { Interval = wait };
                    t.Tick += (s2, e2) => {
                        t.Stop(); if (w != "giris") f.Preview(w);
                        if (png == null) return;
                        var t2 = new System.Windows.Forms.Timer { Interval = 400 };
                        t2.Tick += (s3, e3) => {
                            t2.Stop();
                            using (var bmp = new Bitmap(f.ClientSize.Width, f.ClientSize.Height))
                            {
                                var o = f.PointToScreen(Point.Empty);
                                var r = new Rectangle(o.X - f.Location.X, o.Y - f.Location.Y, f.ClientSize.Width, f.ClientSize.Height);
                                using (var full = new Bitmap(f.Width, f.Height)) { f.DrawToBitmap(full, new Rectangle(0, 0, f.Width, f.Height)); using (var g = Graphics.FromImage(bmp)) g.DrawImage(full, new Rectangle(0, 0, bmp.Width, bmp.Height), r, GraphicsUnit.Pixel); }
                                bmp.Save(png, System.Drawing.Imaging.ImageFormat.Png);
                            }
                            Environment.Exit(0);
                        };
                        t2.Start();
                    };
                    t.Start();
                };
            }
#endif
            Application.Run(f);
            MainForm.DropWork();   // hangi ekranda kapatilirsa kapatilsin acilan paket geride kalmaz
        }
    }
}
