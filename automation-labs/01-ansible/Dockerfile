FROM python:3.12-slim-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends openssh-server \
 && rm -rf /var/lib/apt/lists/* /etc/ssh/ssh_host_* \
 && useradd --create-home --shell /bin/bash netops \
 && printf 'netops:%s\n' "$(head -c 24 /dev/urandom | base64)" | chpasswd \
 && install -d -m 0700 -o netops -g netops /home/netops/.ssh \
 && install -d -m 0755 -o netops -g netops /home/netops/app \
 && printf '[app]\nworkers = 1\n' > /home/netops/app/config.ini \
 && chown netops:netops /home/netops/app/config.ini
COPY lab-entrypoint.sh /usr/local/bin/lab-entrypoint
ENTRYPOINT ["/bin/bash","/usr/local/bin/lab-entrypoint"]
