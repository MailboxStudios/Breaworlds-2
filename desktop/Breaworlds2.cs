using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Reflection;

[assembly: AssemblyTitle("Breaworlds 2")]
[assembly: AssemblyProduct("Breaworlds 2")]
[assembly: AssemblyCompany("Bitdawn Studios")]
[assembly: AssemblyCopyright("Bitdawn Studios & Mailbox Studios")]
[assembly: AssemblyVersion("1.0.0.0")]
[assembly: AssemblyFileVersion("1.0.0.0")]

namespace Breaworlds2Launcher
{
    internal static class Program
    {
        private const string LiveGameUrl = "https://ais-pre-5ii74it4uyumlwco4ilz67-1032899516452.europe-west2.run.app";
        private const string LocalGameUrl = "http://127.0.0.1:3000";

        [STAThread]
        private static void Main()
        {
            string targetUrl = ResolveGameUrl();
            string browserPath = FindAppBrowser();

            if (!string.IsNullOrEmpty(browserPath))
            {
                try
                {
                    ProcessStartInfo appPsi = new ProcessStartInfo();
                    appPsi.FileName = browserPath;
                    appPsi.Arguments = "--app=" + targetUrl + " --window-size=1280,760";
                    appPsi.UseShellExecute = false;
                    Process.Start(appPsi);
                    return;
                }
                catch
                {
                    // Fall back to default browser below
                }
            }

            try
            {
                ProcessStartInfo fallbackPsi = new ProcessStartInfo(targetUrl);
                fallbackPsi.UseShellExecute = true;
                Process.Start(fallbackPsi);
            }
            catch
            {
                try
                {
                    ProcessStartInfo cmdPsi = new ProcessStartInfo("cmd.exe", "/c start \"\" \"" + targetUrl + "\"");
                    cmdPsi.CreateNoWindow = true;
                    cmdPsi.UseShellExecute = false;
                    Process.Start(cmdPsi);
                }
                catch
                {
                    // Ignore launch failure
                }
            }
        }

        private static string ResolveGameUrl()
        {
            try
            {
                string exeDir = AppDomain.CurrentDomain.BaseDirectory;
                if (File.Exists(Path.Combine(exeDir, "server.ts")))
                {
                    HttpWebRequest req = (HttpWebRequest)WebRequest.Create(LocalGameUrl + "/api/health");
                    req.Timeout = 350;
                    req.Method = "GET";
                    using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
                    {
                        if ((int)resp.StatusCode == 200)
                        {
                            return LocalGameUrl;
                        }
                    }
                }
            }
            catch
            {
                // Local server is not running; teleport straight to website
            }
            return LiveGameUrl;
        }

        private static string FindAppBrowser()
        {
            string programFilesX86 = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86);
            string programFiles = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
            string localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);

            string[] candidates = new string[]
            {
                Path.Combine(programFilesX86, "Microsoft", "Edge", "Application", "msedge.exe"),
                Path.Combine(programFiles, "Microsoft", "Edge", "Application", "msedge.exe"),
                Path.Combine(localAppData, "Microsoft", "Edge", "Application", "msedge.exe"),
                Path.Combine(programFiles, "Google", "Chrome", "Application", "chrome.exe"),
                Path.Combine(programFilesX86, "Google", "Chrome", "Application", "chrome.exe"),
                Path.Combine(localAppData, "Google", "Chrome", "Application", "chrome.exe"),
                Path.Combine(programFiles, "BraveSoftware", "Brave-Browser", "Application", "brave.exe"),
                Path.Combine(programFilesX86, "BraveSoftware", "Brave-Browser", "Application", "brave.exe"),
                Path.Combine(localAppData, "BraveSoftware", "Brave-Browser", "Application", "brave.exe")
            };

            for (int i = 0; i < candidates.Length; i++)
            {
                if (!string.IsNullOrEmpty(candidates[i]) && File.Exists(candidates[i]))
                {
                    return candidates[i];
                }
            }
            return null;
        }
    }
}
