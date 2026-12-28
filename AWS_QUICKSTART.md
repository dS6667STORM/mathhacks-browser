# AWS quick start (EC2, Amazon Linux 2023)
1. Launch a t3.small in a public subnet. Attach an Elastic IP. Security group: allow TCP 80 and 443.
2. Point your domain's A record at that IP. HTTPS is required: the proxy's service worker and WebSocket need it.
3. Copy this folder to the server, then run `bash deploy/ec2-setup.sh`, log out and back in.
4. `DOMAIN=proxy.example.com ACCESS_PASSWORD=choose-a-long-one docker compose -f docker-compose.aws.yml up -d --build`
5. Check: `curl https://proxy.example.com/healthz`
