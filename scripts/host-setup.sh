#!/usr/bin/env bash
# What the host agent cannot do without root, asked once (sudo scripts/host-setup.sh [battery limit]):
#  - keyboard lights of the laptops with an N-KEY keyboard (vendor 0b05): the lighting interface only (never the one that carries keystrokes);
#  - battery charge limit: writable by the group, and set to 80 % at boot;
#  - hard disks spun down after 20 minutes without use.
# Undo: sudo rm /etc/udev/rules.d/90-nocturne.rules && sudo udevadm control --reload
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run it with sudo." >&2; exit 1; }
LIMIT="${1:-80}"
[[ "$LIMIT" =~ ^(5[0-9]|[6-9][0-9]|100)$ ]] || { echo "Limit between 50 and 100." >&2; exit 1; }
FILE=/etc/udev/rules.d/90-nocturne.rules
HDPARM="$(command -v hdparm || true)"
cat > "$FILE" <<RULES
KERNEL=="hidraw*", SUBSYSTEM=="hidraw", SUBSYSTEMS=="usb", ATTRS{bInterfaceNumber}=="02", DRIVERS=="usbhid", PROGRAM="/bin/sh -c 'grep -qi 00000B05 /sys/class/hidraw/%k/device/uevent && echo yes'", RESULT=="yes", GROUP="plugdev", MODE="0660"
SUBSYSTEM=="power_supply", KERNEL=="BAT*", TEST=="charge_control_end_threshold", RUN+="/bin/sh -c 'chgrp plugdev /sys%p/charge_control_end_threshold && chmod 664 /sys%p/charge_control_end_threshold'"
ACTION=="add", SUBSYSTEM=="power_supply", KERNEL=="BAT*", TEST=="charge_control_end_threshold", ATTR{charge_control_end_threshold}="$LIMIT"
RULES
if [ -n "$HDPARM" ]; then
  cat >> "$FILE" <<RULES
ACTION=="add", SUBSYSTEM=="block", ENV{DEVTYPE}=="disk", KERNEL=="sd[a-z]", ATTR{queue/rotational}=="1", RUN+="$HDPARM -S 240 /dev/%k"
RULES
  for d in /sys/block/sd[a-z]; do
    [ -e "$d" ] && [ "$(cat "$d/queue/rotational")" = 1 ] || continue
    "$HDPARM" -q -S 240 "/dev/${d##*/}" || echo "${d##*/}: this disk takes no spin-down delay."
  done
fi
udevadm control --reload
udevadm trigger --subsystem-match=hidraw --action=change
udevadm trigger --subsystem-match=power_supply --action=add
udevadm settle
for b in /sys/class/power_supply/BAT*/charge_control_end_threshold; do [ -e "$b" ] && echo "Battery limit: $(cat "$b") %"; done
ls -l /dev/hidraw* 2>/dev/null || true
