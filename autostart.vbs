Set ws = CreateObject("Wscript.Shell")
ws.CurrentDirectory = "E:\luxe-motors"
ws.Run "cmd /c ""E:\luxe-motors\autostart.cmd""", 0, False
