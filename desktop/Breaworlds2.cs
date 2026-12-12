using System;
using System.Diagnostics;
using System.IO;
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
        private const string GameUrl = "https://breaworlds.ai.studio";

        [STAThread]
        private static void Main()
        {
            string browserPath = FindAppBrowser();
            if (!string.IsNullOrEmpty(browserPath))
            {
                try
                {
                    ProcessStartInfo appPsi = new ProcessStartInfo();
                    appPsi.FileName = browserPath;
                    appPsi.Arguments = "--app=" + GameUrl + " --window-size=1280,760";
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
                ProcessStartInfo fallbackPsi = new ProcessStartInfo(GameUrl);
                fallbackPsi.UseShellExecute = true;
                Process.Start(fallbackPsi);
            }
            catch
            {
                // Ignore launch failure
            }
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
                Path.Combine(localAppData, "Google", "Chrome", "Application", "chrome.exe")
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
