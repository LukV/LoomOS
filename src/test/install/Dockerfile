# A clean Ubuntu 24.04 with what a desktop has before LoomOS: systemd, logins, the service behind the login screen,
# another session to choose, and another user with files. grim is only there to take pictures.
FROM ubuntu:24.04
RUN apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends \
    systemd-sysv systemd-container dbus dbus-user-session libpam-systemd accountsservice polkitd sudo curl unzip ca-certificates grim >/dev/null \
 && systemctl mask systemd-networkd-wait-online systemd-resolved getty.target console-getty systemd-udevd systemd-logind-varlink.socket
RUN useradd -m -s /bin/bash -G sudo -c "Anna" anna && echo anna:test-pass | chpasswd \
 && su anna -c 'mkdir ~/Documents ~/.config && echo "a letter" >~/Documents/letter.txt && echo private >~/.config/thing' \
 && mkdir -p /usr/share/wayland-sessions /var/lib/AccountsService/users \
 && printf '[Desktop Entry]\nName=Ubuntu\nExec=/bin/true\nType=Application\n' >/usr/share/wayland-sessions/ubuntu.desktop \
 && printf '[User]\nSession=ubuntu\nSystemAccount=false\n' >/var/lib/AccountsService/users/anna
