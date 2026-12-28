using System;
using System.Runtime.InteropServices;
using System.Threading;

internal static class PushToTalk
{
    [DllImport("user32.dll")]
    private static extern short GetAsyncKeyState(int key);

    private static int Main(string[] args)
    {
        int key;
        if (args.Length != 1 || !Int32.TryParse(args[0], out key) || key < 1 || key > 254)
            return 1;

        // El cierre de la entrada termina también el monitor si el proceso padre cae.
        var parent = new Thread(() =>
        {
            Console.Read();
            Environment.Exit(0);
        });
        parent.IsBackground = true;
        parent.Start();

        bool previous = (GetAsyncKeyState(key) & 0x8000) != 0;
        while (true)
        {
            bool held = (GetAsyncKeyState(key) & 0x8000) != 0;
            if (held != previous)
            {
                Console.WriteLine(held ? "1" : "0");
                previous = held;
            }
            Thread.Sleep(25);
        }
    }
}
