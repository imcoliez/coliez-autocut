"""Baslatilan programlar geride kalmasin (llama-server, sd-cli, yt-dlp): panel, Premiere ya da python aniden kapansa da kapanirlar.

start(cmd, ...): programi acar; onu ve onun actiklarini bu python surecine baglar.
Panel kapaninca python da kapanir: panel kendi surec numarasini COLIEZ_PANEL_PID ile verir (js/studio.js).
"""
import os
import subprocess
import threading

_watching = threading.Event()
CREATE_SUSPENDED = 0x4


def watch_panel():
    """Panelin sureci bitince bu sureci de bitirir (bir kez kurulur). Numara verilmemisse bir sey yapmaz."""
    pid = os.environ.get('COLIEZ_PANEL_PID', '')
    if os.name != 'nt' or not pid.isdigit() or _watching.is_set():
        return
    _watching.set()
    try:
        import ctypes
        from ctypes import wintypes
        k32 = ctypes.WinDLL('kernel32', use_last_error=True)
        k32.OpenProcess.restype = wintypes.HANDLE
        k32.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
        k32.WaitForSingleObject.argtypes = [wintypes.HANDLE, wintypes.DWORD]
        SYNCHRONIZE, INFINITE = 0x100000, 0xFFFFFFFF
        panel = k32.OpenProcess(SYNCHRONIZE, False, int(pid))
        if not panel:
            return

        def wait():
            if k32.WaitForSingleObject(panel, INFINITE) == 0:
                os._exit(1)
        threading.Thread(target=wait, daemon=True).start()
    except Exception:  # noqa: BLE001 - koruma yoksa da calisir
        pass


def close_job(job):
    """Job'u kapatir: icinde hala calisan ne varsa (torunlar dahil) sonlanir."""
    if not job:
        return
    import ctypes
    from ctypes import wintypes
    k32 = ctypes.WinDLL('kernel32')
    k32.CloseHandle.argtypes = [wintypes.HANDLE]
    k32.CloseHandle(job)


def _resume(proc):
    """Donuk acilan programi calistirir"""
    import ctypes
    from ctypes import wintypes
    nt = ctypes.WinDLL('ntdll')
    nt.NtResumeProcess.argtypes = [wintypes.HANDLE]
    nt.NtResumeProcess.restype = ctypes.c_long
    if nt.NtResumeProcess(wintypes.HANDLE(int(proc._handle))) < 0:
        raise OSError('program calistirilamadi')


def start(cmd, **kw):
    """subprocess.Popen gibi acar, (program, job) dondurur. Program donuk acilir, baglandiktan SONRA calisir: once calissaydi
    (yogun bilgisayarda) baglanana kadar actigi yardimci surec bagin disinda kalir, Durdur'dan sonra da yasardi."""
    if os.name != 'nt':
        return subprocess.Popen(cmd, **kw), None
    flags = kw.pop('creationflags', 0)
    proc = subprocess.Popen(cmd, creationflags=flags | CREATE_SUSPENDED, **kw)
    job = kill_with_parent(proc)
    try:
        _resume(proc)
        return proc, job
    except Exception:  # noqa: BLE001 - donuk kalmasin: kapatilir, eski yolla acilir
        proc.kill()
        close_job(job)
    proc = subprocess.Popen(cmd, creationflags=flags, **kw)
    return proc, kill_with_parent(proc)


def kill_with_parent(proc):
    """Windows: baslatilan programi (ve onun actiklarini) bir Job Object'e baglar; python olurse (Durdur, cokme) o da kapanir.
    Olmazsa (Windows degil, ctypes hatasi) sessizce devam edilir. Donus: job tutamaci ya da None; close_job ile kapatilir."""
    if os.name != 'nt':
        return None
    watch_panel()
    try:
        import ctypes
        from ctypes import wintypes
        k32 = ctypes.WinDLL('kernel32', use_last_error=True)

        class LimitInfo(ctypes.Structure):
            _fields_ = [('PerProcessUserTimeLimit', ctypes.c_int64), ('PerJobUserTimeLimit', ctypes.c_int64),
                        ('LimitFlags', wintypes.DWORD), ('MinimumWorkingSetSize', ctypes.c_size_t),
                        ('MaximumWorkingSetSize', ctypes.c_size_t), ('ActiveProcessLimit', wintypes.DWORD),
                        ('Affinity', ctypes.c_size_t), ('PriorityClass', wintypes.DWORD),
                        ('SchedulingClass', wintypes.DWORD)]

        class IoCounters(ctypes.Structure):
            _fields_ = [(n, ctypes.c_uint64) for n in ('ReadOperationCount', 'WriteOperationCount', 'OtherOperationCount',
                                                       'ReadTransferCount', 'WriteTransferCount', 'OtherTransferCount')]

        class ExtLimitInfo(ctypes.Structure):
            _fields_ = [('BasicLimitInformation', LimitInfo), ('IoInfo', IoCounters),
                        ('ProcessMemoryLimit', ctypes.c_size_t), ('JobMemoryLimit', ctypes.c_size_t),
                        ('PeakProcessMemoryUsed', ctypes.c_size_t), ('PeakJobMemoryUsed', ctypes.c_size_t)]

        JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE = 0x2000
        JOB_OBJECT_EXTENDED_LIMIT_INFORMATION = 9
        k32.CreateJobObjectW.restype = wintypes.HANDLE
        k32.CreateJobObjectW.argtypes = [ctypes.c_void_p, wintypes.LPCWSTR]
        k32.SetInformationJobObject.argtypes = [wintypes.HANDLE, ctypes.c_int, ctypes.c_void_p, wintypes.DWORD]
        k32.AssignProcessToJobObject.argtypes = [wintypes.HANDLE, wintypes.HANDLE]
        job = k32.CreateJobObjectW(None, None)
        if not job:
            return None
        info = ExtLimitInfo()
        info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
        if not k32.SetInformationJobObject(job, JOB_OBJECT_EXTENDED_LIMIT_INFORMATION, ctypes.byref(info),
                                           ctypes.sizeof(info)) or \
                not k32.AssignProcessToJobObject(job, wintypes.HANDLE(int(proc._handle))):
            k32.CloseHandle(wintypes.HANDLE(job))
            return None
        return job  # tutamac surec boyunca acik kalir; python kapaninca isletim sistemi kapatir, job oldurur
    except Exception:  # noqa: BLE001 - koruma yoksa da calisir
        return None
