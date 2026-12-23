"""python -I tests/test_vram.py"""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'scripts'))
import vram  # noqa: E402

# surucu oteki programlari saymiyor (AMD): Premiere 3600 MiB kullanirken modele 8176-720-3600 = 3856 kalir
assert vram.target(8176, 7365, 3600) == 7365 - 3856
# kart neredeyse bos: 12 GB kartta model yine tamamen sigar
assert 11500 - vram.target(12288, 11500, 1500) == 12288 - 720 - 1500
# surucu gercek bos yeri soyluyor: iki kez dusulmez
assert vram.target(8176, 4576, 3600) == 720
# kart dolu: hic yer kalmaz, negatif olmaz
assert vram.target(4096, 3900, 5000) == 3900

out = 'Available devices:\n  Vulkan0: AMD Radeon RX 7600 (8176 MiB, 7365 MiB free)\n  CUDA1: NVIDIA (x) (8188 MiB, 7100 MiB free)\n'
assert vram.DEVICE.findall(out) == [('8176', '7365'), ('8188', '7100')]

vram.used_mib = lambda: 3600
for dev, want in (([(8176, 7365)], (['--fit-target', '3509'], 3856)), ([(8176, 7365), (4096, 4000)], ([], None)), ([], ([], None))):
    vram.devices = lambda exe, d=dev: d
    assert vram.plan('x') == want
vram.used_mib = lambda: None
vram.devices = lambda exe: [(8176, 7365)]
assert vram.plan('x') == ([], None)
print('test_vram: OK')
