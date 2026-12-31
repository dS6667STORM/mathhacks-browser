/* The virtual machines: what each one is and how the emulator starts it. Used by vm.html and the Games app.
   Only free, open-source systems. Images come from i.copy.sh, the server of the v86 emulator's author. */
(() => {
  const MB = 1048576, KB = 1024, H = "/p/https/i.copy.sh/";
  const disk = (name, mb, chunk = MB) => ({ url: H + name, size: mb, async: true, fixed_chunk_size: chunk, use_parts: true });
  const whole = (name, size) => ({ url: H + name, size, async: false });
  const ready = (name) => ({ url: H + name });
  // ram in MB, get: what is downloaded before it starts, in MB. web: the browser inside, net: it can reach the internet
  // auto: keys pressed for you while it starts, either when some text shows or after so many seconds
  window.MACHINES = [
    { id: "firefox", name: "Firefox on Linux", kind: "Desktop", about: "The real Firefox, on a real Linux, opening Google.", web: "Firefox", net: true, tip: "The first start takes several minutes. Save it once it is open, and next time it is back in seconds.", get: 15, ram: 512, nic: "virtio", auto: [{ after: 2, type: "./networking.sh; /etc/openrc/init.d/udev start; startx /usr/bin/firefox https://www.google.com\n" }], set: { vga_memory_size: 8 * MB, initial_state: ready("arch_state-v3.bin.zst"), filesystem: { baseurl: H + "arch/" } } },
    { id: "haiku", name: "Haiku", kind: "Desktop", about: "A fast, colourful desktop carrying on from BeOS.", web: "Links browser", net: true, auto: [{ after: 4, type: "networking.sh\n" }], tip: "It goes online by itself. Then type links -g http://example.com in the terminal. It is an old browser, so many modern sites refuse it.", get: 37, ram: 512, set: { hda: disk("haiku-v5/.img", 1342177280), initial_state: ready("haiku_state-v5.bin.zst"), acpi: true } },
    { id: "serenity", name: "SerenityOS", kind: "Desktop", about: "A modern system with a 90s look, written from scratch.", get: 17, ram: 512, set: { hda: disk("serenity-v3/.img.zst", 734003200), initial_state: ready("serenity_state-v4.bin.zst"), mac_address_translation: true } },
    { id: "reactos", name: "ReactOS", kind: "Desktop", about: "An open-source system built to run Windows programs.", get: 18, ram: 512, nic: "virtio", set: { hda: disk("reactos-v3/.img", 734003200), initial_state: ready("reactos_state-v3.bin.zst"), mac_address_translation: true, acpi: true } },
    { id: "arch", name: "Arch Linux", kind: "Linux", about: "A full Linux with a terminal, compilers and Python.", net: true, tip: "Type ./networking.sh to go online and ./startx.sh for a desktop. Firefox, Dillo and Lynx are installed.", get: 15, ram: 512, nic: "virtio", set: { vga_memory_size: 8 * MB, initial_state: ready("arch_state-v3.bin.zst"), filesystem: { baseurl: H + "arch/" } } },
    { id: "dsl", name: "Damn Small Linux", kind: "Linux", about: "A classic small desktop with editors, a music player and games.", get: 50, ram: 256, auto: [{ after: 5, type: "\n" }], set: { cdrom: whole("dsl-4.11.rc2.iso", 52824064) } },
    { id: "slitaz", name: "SliTaz Linux", kind: "Linux", about: "A light Linux desktop with an office's worth of small tools.", get: 54, ram: 512, auto: [{ after: 4, type: "\n" }], set: { hda: whole("slitaz-rolling-2024.iso", 56573952) } },
    { id: "tinycore", name: "Tiny Core Linux", kind: "Linux", about: "A whole Linux desktop in 19 MB.", get: 19, ram: 256, auto: [{ see: "Boot TinyCore", menu: true, type: "\n" }], set: { hda: whole("TinyCore-11.0.iso", 19922944) } },
    { id: "buildroot", name: "Linux terminal", kind: "Linux", about: "Boots straight to a root shell in seconds.", get: 10, ram: 128, set: { bzimage: whole("buildroot-bzimage68.bin", 10068480), filesystem: {}, cmdline: "tsc=reliable mitigations=off random.trust_cpu=on" } },
    { id: "xwoaf", name: "X Window on a Floppy", kind: "Linux", about: "A graphical Linux squeezed into 2 MB.", net: true, get: 2, ram: 256, auto: [{ see: "Please select your keyboard", type: "30\n" }, { see: "login:", type: "root\n" }, { see: "assword:", type: "xwoaf\n" }], set: { cdrom: whole("xwoaf_rebuild4.iso", 2205696) } },
    { id: "openwrt", name: "OpenWrt", kind: "Linux", about: "The Linux that runs inside many home routers.", get: 19, ram: 128, auto: [{ after: 30, type: "\n" }], set: { hda: whole("openwrt-18.06.1-x86-legacy-combined-squashfs.img", 19846474) } },
    { id: "freebsd", name: "FreeBSD", kind: "Unix", about: "The Unix behind many of the internet's big servers.", get: 16, ram: 256, set: { hda: disk("freebsd/.img", 2147483648), initial_state: ready("freebsd_state-v2.bin.zst") } },
    { id: "openbsd", name: "OpenBSD", kind: "Unix", about: "A Unix known above all for its security.", get: 11, ram: 256, set: { hda: disk("openbsd/.img", 1073741824), initial_state: ready("openbsd_state-v2.bin.zst") } },
    { id: "netbsd", name: "NetBSD", kind: "Unix", about: "The Unix that runs on nearly any computer ever made.", get: 20, ram: 256, auto: [{ see: "login:", type: "root\n" }], set: { hda: disk("netbsd/.img", 511000064) } },
    { id: "minix", name: "MINIX 3", kind: "Unix", about: "The teaching system that inspired Linux.", get: 40, ram: 256, auto: [{ see: "login:", type: "root\n" }], set: { cdrom: disk("minix-3.3.0/.iso", 605581312) } },
    { id: "9front", name: "9front", kind: "Unix", about: "Plan 9, the system Unix's makers built next.", get: 6, ram: 128, set: { hda: disk("9front-10931.386/.iso", 489453568), initial_state: ready("9front_state-v3.bin.zst"), acpi: true } },
    { id: "redox", name: "Redox", kind: "Desktop", about: "A new system written in the Rust language.", get: 16, ram: 1024, set: { hda: disk("redox_demo_i686_2024-09-07_1225_harddrive/.img", 671088640), initial_state: ready("redox_state-v2.bin.zst"), acpi: true } },
    { id: "kolibri", name: "KolibriOS", kind: "Desktop", about: "A complete desktop with games that fits on one floppy disk.", net: true, get: 1.4, ram: 256, set: { fda: whole("kolibri.img", 1474560) } },
    { id: "helen", name: "HelenOS", kind: "Desktop", about: "A research system made of many small parts.", get: 25, ram: 256, set: { cdrom: whole("HelenOS-0.14.1-ia32.iso", 25792512) } },
    { id: "aros", name: "AROS", kind: "Desktop", about: "An open-source take on the Amiga desktop.", get: 40, ram: 512, set: { cdrom: disk("tinyaros-pc-i386/.iso", 111175680, 512 * KB) } },
    { id: "syllable", name: "Syllable", kind: "Desktop", about: "An easygoing home desktop from the 2000s.", get: 30, ram: 512, set: { hda: disk("syllable-destop-0.6.7/.img", 500 * MB, 512 * KB) } },
    { id: "oberon", name: "Oberon", kind: "Retro", about: "Niklaus Wirth's text-is-the-interface system.", get: 24, ram: 128, set: { hda: whole("oberon.img", 24 * MB) } },
    { id: "freegem", name: "FreeDOS with GEM", kind: "Retro", about: "DOS with a mouse-driven desktop from the 1980s.", get: 8, ram: 64, set: { hda: disk("freegem/.bin", 209715200, 256 * KB) } },
    { id: "freedos", name: "FreeDOS", kind: "Retro", about: "An open-source DOS prompt.", get: .7, ram: 32, set: { fda: whole("freedos722.img", 737280) } },
    { id: "elks", name: "ELKS", kind: "Retro", about: "Linux cut down for 1980s PCs.", get: 31, ram: 32, auto: [{ see: "login:", type: "root\n" }], set: { hda: whole("elks-hd32-fat.img", 32514048) } },
  ];
  for (const m of window.MACHINES) m.shot = `/img/machines/${m.id}.webp`;
})();
