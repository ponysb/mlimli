"""Run the upstream server and end its process tree when the desktop host exits."""
import os
import runpy
import signal
import sys
import threading
import time


def watch_parent():
    parent = os.getppid()
    if os.name == 'nt':
        import ctypes
        kernel = ctypes.windll.kernel32
        kernel.OpenProcess.restype = ctypes.c_void_p
        kernel.WaitForSingleObject.argtypes = (ctypes.c_void_p, ctypes.c_ulong)
        kernel.CloseHandle.argtypes = (ctypes.c_void_p,)
        handle = kernel.OpenProcess(0x00100000, False, parent)
        if not handle:
            raise RuntimeError('Cannot monitor the desktop process')
        gone = lambda: kernel.WaitForSingleObject(handle, 0) == 0
    else:
        gone = lambda: os.getppid() != parent

    def watch():
        while not gone():
            time.sleep(1)
        if os.name == 'nt':
            import subprocess
            subprocess.run(['taskkill.exe', '/pid', str(os.getpid()), '/t', '/f'], check=False)
        else:
            os.killpg(os.getpgrp(), signal.SIGTERM)
    threading.Thread(target=watch, daemon=True).start()


if __name__ == '__main__':
    server = sys.argv.pop(1)
    sys.argv[0] = server
    sys.path.insert(0, os.path.dirname(server))
    watch_parent()
    runpy.run_path(server, run_name='__main__')
