// Nocturne - lueurs : relais entre Nocturne et les lumières du clavier (Aura / Armoury Crate).
//
// Compilation, avec le compilateur déjà présent dans Windows :
//   %WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe /nologo /codepage:65001 /optimize+ /target:winexe /out:NocturneLueurs.exe NocturneLueurs.cs
//
// Réglages : %APPDATA%\Nocturne\lueurs.json  {"url":"https://…","token":"…"}
// Journal  : %APPDATA%\Nocturne\lueurs.log   (le jeton n'y est jamais écrit)
//
//   NocturneLueurs.exe              relais (sans fenêtre, une seule instance)
//   NocturneLueurs.exe --test       démonstration de 6 secondes, sans serveur
//   NocturneLueurs.exe --stop       arrête le relais en rendant la main à Armoury Crate
//   NocturneLueurs.exe --install    démarrage avec la session Windows (raccourci)
//   NocturneLueurs.exe --uninstall  retire le raccourci et arrête le relais

using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Net;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using Microsoft.Win32;

static class Program
{
    const string InstanceName = @"Local\NocturneLueurs";
    const string StopName = @"Local\NocturneLueurs.Stop";

    [DllImport("kernel32.dll")]
    static extern bool AttachConsole(int processId);

    [MTAThread]
    static int Main(string[] args)
    {
        string option = args.Length > 0 ? args[0].ToLowerInvariant() : "";
        if (option != "") { AttachConsole(-1); Log.Echo = true; }
        try
        {
            switch (option)
            {
                case "": return Run(false);
                case "--test": return Run(true);
                case "--stop": return Stop();
                case "--install":
                    CreateShortcut(ShortcutPath());
                    Log.Write("Démarrage automatique installé.");
                    return 0;
                case "--uninstall":
                    if (File.Exists(ShortcutPath())) File.Delete(ShortcutPath());
                    Log.Write("Démarrage automatique retiré.");
                    return Stop();
                default:
                    Log.Write("Option inconnue. Options : --test, --stop, --install, --uninstall.");
                    return 2;
            }
        }
        catch (Exception e)
        {
            Log.Write("Arrêt sur erreur : " + e.GetType().Name + " - " + e.Message);
            return 1;
        }
    }

    static int Run(bool demo)
    {
        bool first;
        using (Mutex mutex = new Mutex(true, InstanceName, out first))
        {
            if (!first)
            {
                Log.Write("Le relais tourne déjà (--stop pour l'arrêter).");
                return 3;
            }
            Settings settings = null;
            if (!demo)
            {
                string problem;
                settings = Settings.Load(out problem);
                if (settings == null) { Log.Write(problem); return 4; }
            }

            using (EventWaitHandle stop = new EventWaitHandle(false, EventResetMode.ManualReset, StopName))
            {
                Lights lights = new Lights();
                SessionSwitchEventHandler onSwitch = delegate(object s, SessionSwitchEventArgs e)
                {
                    if (e.Reason == SessionSwitchReason.SessionLock || e.Reason == SessionSwitchReason.ConsoleDisconnect)
                        lights.SetPaused(true, false);
                    else if (e.Reason == SessionSwitchReason.SessionUnlock || e.Reason == SessionSwitchReason.ConsoleConnect)
                        lights.SetPaused(false, false);
                };
                PowerModeChangedEventHandler onPower = delegate(object s, PowerModeChangedEventArgs e)
                {
                    if (e.Mode == PowerModes.Suspend) lights.SetPaused(true, false);
                    else if (e.Mode == PowerModes.Resume) lights.SetPaused(false, true);
                };
                SessionEndingEventHandler onEnding = delegate { stop.Set(); lights.Close(4000); };
                SystemEvents.SessionSwitch += onSwitch;
                SystemEvents.PowerModeChanged += onPower;
                SystemEvents.SessionEnding += onEnding;
                try
                {
                    if (demo)
                    {
                        Demo.Play(lights, stop);
                    }
                    else
                    {
                        Log.Write("Relais démarré.");
                        Thread network = new Thread(new Link(lights, settings).Loop);
                        network.IsBackground = true;
                        network.Start();
                        stop.WaitOne();
                    }
                }
                finally
                {
                    SystemEvents.SessionSwitch -= onSwitch;
                    SystemEvents.PowerModeChanged -= onPower;
                    SystemEvents.SessionEnding -= onEnding;
                    lights.Close(8000);
                }
                Log.Write(demo ? "Démonstration terminée." : "Relais arrêté.");
                return lights.Failed ? 5 : 0;
            }
        }
    }

    static int Stop()
    {
        EventWaitHandle stop;
        if (!EventWaitHandle.TryOpenExisting(StopName, out stop)) return 0;
        using (stop) stop.Set();
        return 0;
    }

    static string ShortcutPath()
    {
        return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Startup), "Nocturne lueurs.lnk");
    }

    static void CreateShortcut(string path)
    {
        string exe = System.Reflection.Assembly.GetExecutingAssembly().Location;
        dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
        dynamic link = shell.CreateShortcut(path);
        link.TargetPath = exe;
        link.WorkingDirectory = Path.GetDirectoryName(exe);
        link.Description = "Lueurs du clavier pour Nocturne";
        link.Save();
    }
}

static class Log
{
    public static bool Echo;
    static readonly object Gate = new object();

    public static string Folder
    {
        get { return Path.Combine(Environment.GetEnvironmentVariable("APPDATA") ?? ".", "Nocturne"); }
    }

    public static void Write(string text)
    {
        lock (Gate)
        {
            try
            {
                Directory.CreateDirectory(Folder);
                string path = Path.Combine(Folder, "lueurs.log");
                FileInfo info = new FileInfo(path);
                if (info.Exists && info.Length > 200000) info.Delete();
                File.AppendAllText(path, DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss ") + text + Environment.NewLine, new UTF8Encoding(false));
            }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
            if (Echo) Console.WriteLine(text);
        }
    }
}

sealed class Settings
{
    public Uri Address;
    public string Token;

    public static Settings Load(out string problem)
    {
        string path = Path.Combine(Log.Folder, "lueurs.json");
        problem = "Réglages illisibles : lueurs.json doit contenir {\"url\":\"https://…\",\"token\":\"…\"}.";
        if (!File.Exists(path))
        {
            problem = "Réglages absents : créer %APPDATA%\\Nocturne\\lueurs.json avec {\"url\":\"https://…\",\"token\":\"…\"}.";
            return null;
        }
        try
        {
            IDictionary<string, object> json = Json.Parse(File.ReadAllText(path));
            string url = Json.Text(json, "url"), token = Json.Text(json, "token");
            Uri address;
            if (string.IsNullOrWhiteSpace(token) || url == null) return null;
            if (!Uri.TryCreate(url.TrimEnd('/') + "/api/v1/lights", UriKind.Absolute, out address)) return null;
            // Le jeton ne voyage jamais en clair, sauf vers cette même machine.
            if (address.Scheme != "https" && !(address.Scheme == "http" && address.IsLoopback))
            {
                problem = "Réglages refusés : l'adresse doit commencer par https://.";
                return null;
            }
            return new Settings { Address = address, Token = token.Trim() };
        }
        catch (IOException) { return null; }
        catch (ArgumentException) { return null; }
        catch (InvalidOperationException) { return null; }
    }
}

static class Json
{
    public static IDictionary<string, object> Parse(string text)
    {
        return new JavaScriptSerializer().DeserializeObject(text) as IDictionary<string, object>;
    }

    public static object Get(IDictionary<string, object> source, string name)
    {
        object value;
        return source != null && source.TryGetValue(name, out value) ? value : null;
    }

    public static string Text(IDictionary<string, object> source, string name) { return Get(source, name) as string; }

    public static int Number(IDictionary<string, object> source, string name, int fallback, int min, int max)
    {
        object value = Get(source, name);
        if (!(value is int || value is decimal || value is double)) return fallback;
        return (int)Math.Max(min, Math.Min(max, Convert.ToDouble(value, CultureInfo.InvariantCulture)));
    }
}

/// Connexion au serveur : flux d'événements, reconnexion de 2 s à 60 s.
sealed class Link
{
    readonly Lights lights;
    Settings settings;

    public Link(Lights lights, Settings settings) { this.lights = lights; this.settings = settings; }

    public void Loop()
    {
        ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12;
        int delay = 2;
        string lastProblem = null;
        while (true)
        {
            Stopwatch open = new Stopwatch();
            string problem;
            try
            {
                Listen(open);
                problem = "connexion fermée par le serveur";
            }
            catch (WebException e)
            {
                HttpWebResponse reply = e.Response as HttpWebResponse;
                problem = reply == null ? "serveur injoignable (" + e.Status + ")" : "réponse HTTP " + (int)reply.StatusCode;
                if (reply != null && reply.StatusCode == HttpStatusCode.Unauthorized) problem += ", jeton refusé";
                if (e.Response != null) e.Response.Close();
            }
            catch (ApplicationException e) { problem = e.Message; }
            catch (IOException) { problem = "connexion perdue"; }
            catch (Exception e) { problem = "erreur " + e.GetType().Name; }

            lights.SetConnected(false);
            if (open.Elapsed.TotalSeconds >= 30) delay = 2;
            if (problem != lastProblem) Log.Write("Hors ligne : " + problem + ". Nouvel essai dans " + delay + " s.");
            lastProblem = open.IsRunning ? null : problem;
            Thread.Sleep(delay * 1000);
            delay = Math.Min(60, delay * 2);

            // Un nouveau jeton est pris en compte sans redémarrer.
            string ignored;
            settings = Settings.Load(out ignored) ?? settings;
        }
    }

    void Listen(Stopwatch open)
    {
        HttpWebRequest request = (HttpWebRequest)WebRequest.Create(settings.Address);
        request.Accept = "text/event-stream";
        request.UserAgent = "nocturne-lueurs";
        request.Headers["Authorization"] = "Bearer " + settings.Token;
        request.Headers["Cache-Control"] = "no-cache";
        request.AllowAutoRedirect = false;
        request.Timeout = 20000;
        request.ReadWriteTimeout = 35000; // le serveur envoie « : ping » toutes les 15 s
        using (HttpWebResponse reply = (HttpWebResponse)request.GetResponse())
        {
            if (reply.StatusCode != HttpStatusCode.OK)
                throw new ApplicationException("réponse HTTP " + (int)reply.StatusCode);
            using (StreamReader reader = new StreamReader(reply.GetResponseStream(), Encoding.UTF8))
            {
                open.Start();
                lights.SetConnected(true);
                Log.Write("Connecté à " + settings.Address.Host + ".");
                string line;
                while ((line = reader.ReadLine()) != null)
                    if (line.StartsWith("data:", StringComparison.Ordinal)) lights.Receive(line.Substring(5));
            }
        }
    }
}

struct Rgb
{
    public double R, G, B;

    public static bool TryParse(string text, out Rgb color)
    {
        color = new Rgb();
        int value;
        if (text == null || text.Length != 7 || text[0] != '#') return false;
        if (!int.TryParse(text.Substring(1), NumberStyles.AllowHexSpecifier, CultureInfo.InvariantCulture, out value)) return false;
        color.R = value >> 16; color.G = (value >> 8) & 255; color.B = value & 255;
        return true;
    }

    public Rgb Mix(Rgb other, double part)
    {
        Rgb c = new Rgb();
        c.R = R + (other.R - R) * part; c.G = G + (other.G - G) * part; c.B = B + (other.B - B) * part;
        return c;
    }

    /// Format du SDK Aura : 0x00BBGGRR.
    public uint ToAura() { return (uint)Math.Round(R) | (uint)Math.Round(G) << 8 | (uint)Math.Round(B) << 16; }
}

/// Touches physiques : nom KeyboardEvent.code, code du SDK Aura (annexe A), position en largeurs de touche.
sealed class PhysicalKey
{
    public string Name;
    public int AuraCode;
    public double X, Y;

    // L'ordre compte : quand deux touches partagent une même lampe, la première la garde.
    const string Table =
        "0 Escape:01:.5 F1:3B:2.5 F2:3C:3.5 F3:3D:4.5 F4:3E:5.5 F5:3F:7 F6:40:8 F7:41:9 F8:42:10 F9:43:11.5 F10:44:12.5 F11:57:13.5 F12:58:14.5|" +
        "1 Backquote:29:.5 Digit1:02:1.5 Digit2:03:2.5 Digit3:04:3.5 Digit4:05:4.5 Digit5:06:5.5 Digit6:07:6.5 Digit7:08:7.5 Digit8:09:8.5 Digit9:0A:9.5 Digit0:0B:10.5 Minus:0C:11.5 Equal:0D:12.5 Backspace:0E:14|" +
        "2 Tab:0F:.75 KeyQ:10:2 KeyW:11:3 KeyE:12:4 KeyR:13:5 KeyT:14:6 KeyY:15:7 KeyU:16:8 KeyI:17:9 KeyO:18:10 KeyP:19:11 BracketLeft:1A:12 BracketRight:1B:13 Backslash:2B:14.25|" +
        "3 CapsLock:3A:.9 KeyA:1E:2.25 KeyS:1F:3.25 KeyD:20:4.25 KeyF:21:5.25 KeyG:22:6.25 KeyH:23:7.25 KeyJ:24:8.25 KeyK:25:9.25 KeyL:26:10.25 Semicolon:27:11.25 Quote:28:12.25 Enter:1C:13.9|" +
        "4 ShiftLeft:2A:.6 IntlBackslash:56:1.75 KeyZ:2C:2.75 KeyX:2D:3.75 KeyC:2E:4.75 KeyV:2F:5.75 KeyB:30:6.75 KeyN:31:7.75 KeyM:32:8.75 Comma:33:9.75 Period:34:10.75 Slash:35:11.75 ShiftRight:36:13.6|" +
        "5 ControlLeft:1D:.6 MetaLeft:DB:1.9 AltLeft:38:3.1 Space:39:6.5 AltRight:B8:10 ControlRight:9D:12 ArrowUp:C8:13.5|" +
        "5.6 ArrowLeft:CB:12.5 ArrowDown:D0:13.5 ArrowRight:CD:14.5|" +
        "0 Delete:D3:15.5 PrintScreen:B7:16 ScrollLock:46:17 Pause:C5:18|" +
        "1 Insert:D2:16 Home:C7:17 PageUp:C9:18|2 End:CF:17 PageDown:D1:18|5 ContextMenu:DD:11.3|" +
        "1 NumLock:45:19.5 NumpadDivide:B5:20.5 NumpadMultiply:37:21.5 NumpadSubtract:4A:22.5|" +
        "2 Numpad7:47:19.5 Numpad8:48:20.5 Numpad9:49:21.5 NumpadAdd:4E:22.5|3 Numpad4:4B:19.5 Numpad5:4C:20.5 Numpad6:4D:21.5|" +
        "4 Numpad1:4F:19.5 Numpad2:50:20.5 Numpad3:51:21.5 NumpadEnter:9C:22.5|5 Numpad0:52:20 NumpadDecimal:53:21.5";

    public static readonly List<PhysicalKey> All = Read();

    static List<PhysicalKey> Read()
    {
        List<PhysicalKey> keys = new List<PhysicalKey>();
        foreach (string row in Table.Split('|'))
        {
            string[] cells = row.Split(' ');
            for (int i = 1; i < cells.Length; i++)
            {
                string[] part = cells[i].Split(':');
                keys.Add(new PhysicalKey
                {
                    Name = part[0],
                    AuraCode = Convert.ToInt32(part[1], 16),
                    X = double.Parse(part[2], CultureInfo.InvariantCulture),
                    Y = double.Parse(cells[0], CultureInfo.InvariantCulture)
                });
            }
        }
        return keys;
    }

    public static PhysicalKey Find(string name) { return All.Find(delegate(PhysicalKey k) { return k.Name == name; }); }
}

sealed class Picture
{
    public Rgb Base;
    public readonly Dictionary<string, Rgb> Keys = new Dictionary<string, Rgb>();
}

/// Éclair (Wave = false) ou anneau qui s'étend depuis une touche (Wave = true).
sealed class Overlay
{
    public bool Wave;
    public Rgb Color;
    public long Start;
    public int Length;
    public HashSet<string> Keys;
    public double X = 7.5, Y = 2.5;

    /// key = null : lampe qui n'appartient à aucune touche connue.
    public Rgb Apply(PhysicalKey key, Rgb under, long now)
    {
        double t = (now - Start) / (double)Length;
        if (t < 0 || t >= 1) return under;
        if (!Wave)
        {
            if (Keys != null && (key == null || !Keys.Contains(key.Name))) return under;
            return under.Mix(Color, t < 0.6 ? 1 : (1 - t) / 0.4);
        }
        if (key == null) return under;
        double dx = key.X - X, dy = key.Y - Y;
        double farthest = Math.Max(X, 15 - X) + 2;
        double gap = Math.Abs(Math.Sqrt(dx * dx + dy * dy) - t * farthest);
        return gap >= 1.6 ? under : under.Mix(Color, (1 - gap / 1.6) * (1 - 0.5 * t));
    }
}

/// État voulu et fil d'exécution des lumières (seul à toucher au SDK, dans un appartement STA).
sealed class Lights
{
    const int FrameMs = 33, IdleMs = 5 * 60 * 1000, OfflineMs = 10 * 1000, RetryMs = 30 * 1000;

    readonly object gate = new object();
    readonly AutoResetEvent wake = new AutoResetEvent(false);
    readonly Stopwatch clock = Stopwatch.StartNew();
    readonly Thread thread;

    Picture picture;
    readonly List<Overlay> overlays = new List<Overlay>();
    bool connected, paused, closing, forgetDevice, wasConnected;
    long lastMessage, offlineSince;

    public volatile bool Failed;

    public Lights()
    {
        thread = new Thread(Loop);
        thread.SetApartmentState(ApartmentState.STA);
        thread.IsBackground = true;
        thread.Start();
    }

    public void SetConnected(bool value)
    {
        lock (gate)
        {
            if (connected && !value) offlineSince = clock.ElapsedMilliseconds;
            connected = value;
            if (value) wasConnected = true;
        }
        wake.Set();
    }

    public void SetPaused(bool value, bool deviceMayHaveChanged)
    {
        lock (gate) { paused = value; forgetDevice |= deviceMayHaveChanged; }
        wake.Set();
    }

    public void Close(int waitMs)
    {
        lock (gate) closing = true;
        wake.Set();
        thread.Join(waitMs);
    }

    /// Un message JSON du serveur. Un message mal formé est ignoré.
    public void Receive(string text)
    {
        IDictionary<string, object> json;
        try { json = Json.Parse(text); }
        catch (ArgumentException) { return; }
        catch (InvalidOperationException) { return; }
        if (json == null) return;

        lock (gate)
        {
            long now = clock.ElapsedMilliseconds;
            lastMessage = now;
            if (true.Equals(Json.Get(json, "off"))) { picture = null; overlays.Clear(); }

            IDictionary<string, object> keys = Json.Get(json, "keys") as IDictionary<string, object>;
            Rgb color;
            bool hasBase = Rgb.TryParse(Json.Text(json, "base"), out color);
            if (keys != null || hasBase)
            {
                Picture next = new Picture();
                next.Base = color;
                if (keys != null)
                    foreach (KeyValuePair<string, object> pair in keys)
                        if (Rgb.TryParse(pair.Value as string, out color)) next.Keys[pair.Key] = color;
                picture = next;
            }

            IDictionary<string, object> flash = Json.Get(json, "flash") as IDictionary<string, object>;
            if (flash != null && Rgb.TryParse(Json.Text(flash, "color"), out color))
            {
                Overlay o = new Overlay { Color = color, Start = now, Length = Json.Number(flash, "ms", 250, 40, 5000) };
                object[] names = Json.Get(flash, "keys") as object[];
                if (names != null)
                {
                    o.Keys = new HashSet<string>();
                    foreach (object name in names) if (name is string) o.Keys.Add((string)name);
                }
                AddOverlay(o);
            }

            IDictionary<string, object> wave = Json.Get(json, "wave") as IDictionary<string, object>;
            if (wave != null && Rgb.TryParse(Json.Text(wave, "color"), out color))
            {
                Overlay o = new Overlay { Wave = true, Color = color, Start = now, Length = Json.Number(wave, "ms", 900, 100, 5000) };
                PhysicalKey from = PhysicalKey.Find(Json.Text(wave, "from"));
                if (from != null) { o.X = from.X; o.Y = from.Y; }
                AddOverlay(o);
            }
        }
        wake.Set();
    }

    void AddOverlay(Overlay o)
    {
        if (picture == null) return; // la main n'est prise que sur un tableau
        if (overlays.Count >= 8) overlays.RemoveAt(0);
        overlays.Add(o);
    }

    void Loop()
    {
        AuraKeyboards aura = null;
        bool control = false;
        long lastFrame = -FrameMs, retryAt = 0;
        while (true)
        {
            Picture show = null;
            Overlay[] over = null;
            bool leave, reset, prepare;
            long wait = Timeout.Infinite, now;
            lock (gate)
            {
                now = clock.ElapsedMilliseconds;
                leave = closing;
                reset = forgetDevice; forgetDevice = false;
                prepare = wasConnected;
                if (picture != null)
                {
                    long left = lastMessage + IdleMs - now;
                    if (!connected) left = Math.Min(left, offlineSince + OfflineMs - now);
                    if (left <= 0) { picture = null; overlays.Clear(); }
                    else
                    {
                        wait = left;
                        if (!paused && !leave)
                        {
                            show = picture;
                            overlays.RemoveAll(delegate(Overlay o) { return now >= o.Start + o.Length; });
                            over = overlays.ToArray();
                        }
                    }
                }
            }

            try
            {
                if (show == null && control)
                {
                    control = false;
                    aura.Release();
                    Log.Write("Lumières rendues à Armoury Crate.");
                }
                if (reset && !control && aura != null) { aura.Dispose(); aura = null; }
                if (leave)
                {
                    if (aura != null) aura.Dispose();
                    return;
                }
                if (now < retryAt) wait = wait < 0 ? retryAt - now : Math.Min(wait, retryAt - now);
                else
                {
                    // La recherche du clavier prend 2 à 3 s : elle est faite dès la connexion, sans prendre la main.
                    if (aura == null && (show != null || prepare)) { aura = new AuraKeyboards(); if (show != null) continue; }
                    if (show != null)
                    {
                        long early = lastFrame + FrameMs - now;
                        if (early > 0) wait = early;
                        else
                        {
                            if (!control)
                            {
                                control = true;
                                aura.Take();
                                Log.Write("Lumières prises (" + aura.Description + ").");
                            }
                            lastFrame = now;
                            aura.Draw(show, over, now);
                            if (over.Length > 0) wait = Math.Max(1, lastFrame + FrameMs - clock.ElapsedMilliseconds);
                        }
                    }
                }
            }
            catch (Exception e)
            {
                Failed = true;
                Log.Write("Lumières indisponibles : " + e.Message + " Nouvel essai dans 30 s.");
                if (aura != null) aura.Dispose(); // le SDK rend aussi la main quand il est libéré
                aura = null;
                control = false;
                retryAt = clock.ElapsedMilliseconds + RetryMs;
                if (leave) return;
                continue;
            }
            wake.WaitOne((int)wait);
        }
    }
}

/// Claviers vus par le SDK Aura (objet COM « aura.sdk.1 », installé avec Armoury Crate).
sealed class AuraKeyboards
{
    sealed class Board
    {
        public dynamic Device;
        public object[] Lamps;
        public uint[] Sent;
        public PhysicalKey[] Owner;           // clavier touche par touche : propriétaire de chaque lampe
        public List<PhysicalKey>[] Zones;     // clavier à zones : touches de chaque zone
    }

    dynamic sdk;
    readonly List<Board> boards = new List<Board>();

    public string Description { get; private set; }

    public AuraKeyboards()
    {
        Type type = Type.GetTypeFromProgID("aura.sdk.1");
        if (type == null) throw new InvalidOperationException("SDK Aura absent (il s'installe avec Armoury Crate).");
        try
        {
            sdk = Activator.CreateInstance(type);
            dynamic devices = sdk.Enumerate(0);
            for (int i = 0; i < devices.Count; i++)
            {
                dynamic device = devices[i];
                if (((uint)device.Type & 0xF0000) == 0x80000) boards.Add(Describe(device));
            }
            if (boards.Count == 0) throw new InvalidOperationException("Aucun clavier Aura trouvé.");
        }
        catch { Dispose(); throw; }
    }

    Board Describe(dynamic device)
    {
        Board board = new Board();
        board.Device = device;
        uint type = (uint)device.Type;
        int width = (int)device.Width, height = (int)device.Height;
        dynamic lamps = device.Lights;
        int count = lamps.Count;
        board.Lamps = new object[count];
        for (int i = 0; i < count; i++) board.Lamps[i] = lamps[i];

        if ((type & 0xFFF) != 0 || count <= 8)
        {
            double span = type == 0x81001 ? 15 : 23;
            board.Zones = new List<PhysicalKey>[count];
            for (int i = 0; i < count; i++) board.Zones[i] = new List<PhysicalKey>();
            foreach (PhysicalKey key in PhysicalKey.All)
                if (key.X < span && count > 0) board.Zones[(int)(key.X / span * count)].Add(key);
            Description = (string)device.Name + ", " + count + " zones";
            return board;
        }

        Dictionary<int, int> places = new Dictionary<int, int>();
        dynamic keys = device.Keys;
        int keyCount = keys.Count;
        for (int i = 0; i < keyCount; i++)
        {
            dynamic key = keys[i];
            places[(int)key.Code] = (int)key.Y * width + (int)key.X;
        }
        board.Owner = new PhysicalKey[count];
        // Portables ROG touche par touche : les grandes touches ont plusieurs lampes, le SDK n'en nomme qu'une.
        if (type == 0x81000 && width == 21 && height == 8)
        {
            Own(board, "Backspace", 55, 57);
            Own(board, "Enter", 97, 99);
            Own(board, "ShiftRight", 118, 120);
            Own(board, "Space", 130, 133);
        }
        foreach (PhysicalKey key in PhysicalKey.All)
        {
            int place;
            if (places.TryGetValue(key.AuraCode, out place)) Own(board, key.Name, place, place);
        }
        Description = (string)device.Name + ", touche par touche, " + count + " lampes";
        return board;
    }

    static void Own(Board board, string name, int first, int last)
    {
        for (int i = first; i <= last; i++)
            if (i >= 0 && i < board.Owner.Length && board.Owner[i] == null) board.Owner[i] = PhysicalKey.Find(name);
    }

    public void Take()
    {
        sdk.SwitchMode();
        foreach (Board board in boards) board.Sent = null; // tout renvoyer
    }

    public void Release() { sdk.ReleaseControl(0); }

    public void Draw(Picture picture, Overlay[] overlays, long now)
    {
        foreach (Board board in boards)
        {
            bool all = board.Sent == null, changed = all;
            if (all) board.Sent = new uint[board.Lamps.Length];
            for (int i = 0; i < board.Lamps.Length; i++)
            {
                uint color;
                if (board.Zones == null) color = ColorOf(board.Owner[i], picture, overlays, now).ToAura();
                else
                {
                    Rgb sum = new Rgb();
                    foreach (PhysicalKey key in board.Zones[i])
                    {
                        Rgb c = ColorOf(key, picture, overlays, now);
                        sum.R += c.R; sum.G += c.G; sum.B += c.B;
                    }
                    int n = Math.Max(1, board.Zones[i].Count);
                    sum.R /= n; sum.G /= n; sum.B /= n;
                    color = sum.ToAura();
                }
                if (!all && board.Sent[i] == color) continue;
                ((dynamic)board.Lamps[i]).Color = color;
                board.Sent[i] = color;
                changed = true;
            }
            if (changed) board.Device.Apply();
        }
    }

    static Rgb ColorOf(PhysicalKey key, Picture picture, Overlay[] overlays, long now)
    {
        Rgb color;
        if (key == null || !picture.Keys.TryGetValue(key.Name, out color)) color = picture.Base;
        foreach (Overlay overlay in overlays) color = overlay.Apply(key, color, now);
        return color;
    }

    public void Dispose()
    {
        boards.Clear();
        object com = sdk;
        sdk = null;
        if (com == null) return;
        try { Marshal.FinalReleaseComObject(com); }
        catch (Exception) { }
    }
}

/// Démonstration de 6 secondes : passe par les mêmes messages que le serveur.
static class Demo
{
    const string Fingers =
        "KeyQ,KeyA,KeyZ,Digit1,IntlBackslash=#ff2d55 KeyW,KeyS,KeyX,Digit2=#ff9500 KeyE,KeyD,KeyC,Digit3=#ffe000 " +
        "KeyR,KeyF,KeyV,KeyT,KeyG,KeyB,Digit4,Digit5=#34c759 KeyY,KeyH,KeyN,KeyU,KeyJ,KeyM,Digit6,Digit7=#00c7e6 " +
        "KeyI,KeyK,Comma,Digit8=#0a5cff KeyO,KeyL,Period,Digit9=#8a3cff KeyP,Semicolon,Slash,Digit0=#ff3cc8";

    public static void Play(Lights lights, WaitHandle stop)
    {
        lights.SetConnected(true);
        string[] typed = { "KeyF", "KeyJ", "KeyD", "KeyK", "Space", "KeyA" };
        // La recherche du clavier se fait avant le début des 6 secondes.
        if (stop.WaitOne(3500)) return;
        for (int i = 0; i < typed.Length; i++)
        {
            lights.Receive(Scene(typed[i]));
            if (i == 1) lights.Receive("{\"flash\":{\"color\":\"#ff0000\",\"ms\":300}}");
            if (i == 3) lights.Receive("{\"wave\":{\"color\":\"#ffffff\",\"ms\":900,\"from\":\"KeyF\"}}");
            if (i == 5) lights.Receive("{\"flash\":{\"color\":\"#ff0000\",\"ms\":600,\"keys\":[\"KeyA\",\"KeyS\"]}}");
            if (stop.WaitOne(1000)) return;
        }
        lights.Receive("{\"off\":true}");
    }

    static string Scene(string next)
    {
        StringBuilder text = new StringBuilder("{\"base\":\"#040410\",\"keys\":{");
        foreach (string group in Fingers.Split(' '))
        {
            string[] part = group.Split('=');
            Rgb color;
            Rgb.TryParse(part[1], out color);
            string dim = string.Format("#{0:x2}{1:x2}{2:x2}", (int)color.R / 4, (int)color.G / 4, (int)color.B / 4);
            foreach (string key in part[0].Split(',')) if (key != next) text.Append("\"" + key + "\":\"" + dim + "\",");
        }
        return text.Append("\"" + next + "\":\"#ffffff\"}}").ToString();
    }
}
