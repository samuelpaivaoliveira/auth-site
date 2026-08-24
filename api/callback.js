const axios = require("axios");
const geoip = require("geoip-lite");

const API = "https://discord.com/api/v10";

module.exports = async (req, res) => {
  let step = "in\u00edcio";
  try {
    const { code } = req.query;
    if (!code) throw new Error("code ausente");

    step = "configura\u00e7\u00e3o (vari\u00e1veis de ambiente)";
    const {
      CLIENT_ID,
      CLIENT_SECRET,
      BOT_TOKEN,
      GUILD_ID,
      CANAL_LOGS,
      CARGO_VERIFICADO,
      REDIRECT_URI
    } = process.env;

    const required = { CLIENT_ID, CLIENT_SECRET, BOT_TOKEN, CANAL_LOGS, CARGO_VERIFICADO, REDIRECT_URI };
    const missing = Object.keys(required).filter((k) => !required[k]);
    if (missing.length) throw new Error(`Vari\u00e1veis ausentes: ${missing.join(", ")}`);

    const ip = (req.headers["x-forwarded-for"] || "").split(",")[0].trim() || req.socket?.remoteAddress || "desconhecido";
    const location = geoip.lookup(ip);
    let locationInfo = "Localiza\u00e7\u00e3o n\u00e3o dispon\u00edvel";
    if (location) locationInfo = `${location.city}, ${location.region}, ${location.country}`;
    const deviceInfo = parseUserAgent(req.headers["user-agent"] || "");

    step = "troca do code por token (Discord)";
    const responseToken = await axios.post(
      `${API}/oauth2/token`,
      `client_id=${CLIENT_ID}&client_secret=${CLIENT_SECRET}&code=${encodeURIComponent(code)}&grant_type=authorization_code&redirect_uri=${encodeURIComponent(REDIRECT_URI)}&scope=identify+email`,
      { headers: { "Content-Type": "application/x-www-form-urlencoded" } }
    );
    const token = responseToken.data;

    step = "buscar usu\u00e1rio (Discord)";
    const userResponse = await axios.get(`${API}/users/@me`, {
      headers: { authorization: `${token.token_type} ${token.access_token}` }
    });
    const user = userResponse.data;
    const userid = user.id;

    try {
      const kvUrl = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
      const kvToken = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
      if (kvUrl && kvToken) {
        const kvRes = await fetch(kvUrl, {
          method: "POST",
          headers: { authorization: `Bearer ${kvToken}`, "content-type": "application/json" },
          body: JSON.stringify(["hset", "users", userid, token.refresh_token])
        });
        if (!kvRes.ok) throw new Error(`Redis REST ${kvRes.status}: ${await kvRes.text()}`);
      }
    } catch (e) {
      console.error("Falha ao salvar refresh_token no Redis:", e);
    }

    step = "descobrir servidor pelo canal de logs (Discord)";
    const botHeaders = { authorization: `Bot ${BOT_TOKEN}` };

    const channelResponse = await axios.get(`${API}/channels/${CANAL_LOGS}`, { headers: botHeaders });
    const guildId = channelResponse.data.guild_id || GUILD_ID;

    step = "buscar servidor (Discord)";
    const guildResponse = await axios.get(`${API}/guilds/${guildId}`, { headers: botHeaders });
    const guild = guildResponse.data;

    try {
      await axios.put(
        `${API}/guilds/${guildId}/members/${userid}/roles/${CARGO_VERIFICADO}`,
        {},
        { headers: botHeaders }
      );
    } catch (e) {}

    try {
      await axios.post(
        `${API}/channels/${CANAL_LOGS}/messages`,
        {
          embeds: [
            {
              title: `${guild.name} | Verificado com sucesso!`,
              description: `- **O Usu\u00e1rio <@${userid}> foi verificado com sucesso!**`,
              color: 5763719,
              fields: [
                { name: "\ud83d\udc64 Usu\u00e1rio:", value: `<@${userid}> (\`${user.id}\`)`, inline: true },
                { name: "\ud83c\udf10 IP do usu\u00e1rio", value: `||${ip}||`, inline: true },
                { name: "\ud83d\udd27 Email:", value: `${user.email || "N/A"}`, inline: true },
                {
                  name: "\u26a1 Informa\u00e7\u00f5es adicionais",
                  value: `- \ud83c\udde7\ud83c\uddf7 **Localiza\u00e7\u00e3o:** \`${locationInfo}\`\n- \ud83d\udda5 **Dispositivo:** \`${deviceInfo}\``,
                  inline: true
                }
              ]
            }
          ]
        },
        { headers: { ...botHeaders, "Content-Type": "application/json" } }
      );
    } catch (e) {}

    res.status(200).send(`<!DOCTYPE html><html lang="en"><head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Verifica\u00e7\u00e3o Concluida</title>
<link rel="shortcut icon" href="${guild.icon ? guild.icon : 'https://media.discordapp.net/attachments/1208586056652562434/1254231366695125043/logo.png'}" type="image/x-icon">
<style>
            @import url("https://fonts.googleapis.com/css2?family=Montserrat:ital,wght@0,100;0,200;0,300;0,400;0,500;0,600;0,700;0,800;0,900;1,100;1,200;1,300;1,400;1,500;1,600;1,700;1,800;1,900&display=swap");
            @import url("https://fonts.googleapis.com/css2?family=Open+Sans&family=Poppins:wght@500;600;700&display=swap");

            body {
                font-family: Montserrat;
                margin: 0;
                width: 100vw;
                height: 100vh;
                display: flex;
                align-items: center;
                justify-content: center;
                background: url(https://media.discordapp.net/attachments/1177073843857281075/1256065203943243889/Banner.png);
                background-repeat: no-repeat;
                background-size: cover;
                background-position-x: center;
                background-color: #000011;
            }

            main {
                width: 100vw;
                height: 100vh;
                display: flex;
                flex-direction: column;
                align-items: center;
                justify-content: center;
                color: white;
                backdrop-filter: blur(8px);
            }

            .content {
                min-width: 30vw;
                max-width: 30vw;
                background-color: #00000099;
                backdrop-filter: blur(24px);
                padding: 2rem;
                border-radius: 10px;
            }

            .verified-text {
                background-color: #10a64a90;
                padding: 1rem;
                display: flex;
                gap: 1rem;
                border-radius: 10px;
                border: 2px solid #1eff0090;
                width: calc(100% - 2rem);
                font-size: 90%;
            }

            .verified-text * {
                margin: 0;
            }

            .verified-text>div {
                display: flex;
                flex-direction: column;
            }

            .verified-text>svg {
                width: 50px;
            }

            .apresentation {
                text-align: center;
                display: flex;
                flex-direction: column;
                align-items: center;
            }

            .apresentation>h1 {
                margin-bottom: 0;
            }

            .apresentation>p {
                font-size: 150%;
            }

            .apresentation>img {
                width: 15rem;
                border-radius: 9999px;
                margin-bottom: 20px;
                border-color: white;
                border-spacing: 10px;
            }

            @media screen and (max-width: 720px) {
                .content {
                    max-width: 90vw;
                    min-width: 90vw;
                    font-size: 80%;
                    padding: 1rem;
                }

                .verified-text {
                    font-size: 80%;
                    padding: .7rem;
                    gap: .7rem;
                }

                .verified-text>svg {
                    width: 30px;
                }

                .apresentation>img {
                    width: 10rem;
                    border: white;
                }
            }
        </style>
</head>
<body>
<main>
<div class="content">
<div class="verified-text">
<svg id="Layer_1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 122.88 116.87">
<polygon fill="#028dff" fill-rule="evenodd" points="61.37 8.24 80.43 0 90.88 17.79 111.15 22.32 109.15 42.85 122.88 58.43 109.2 73.87 111.15 94.55 91 99 80.43 116.87 61.51 108.62 42.45 116.87 32 99.08 11.73 94.55 13.73 74.01 0 58.43 13.68 42.99 11.73 22.32 31.88 17.87 42.45 0 61.37 8.24 61.37 8.24"></polygon>
<path class="cls-2" fill="white" d="M37.92,65c-6.07-6.53,3.25-16.26,10-10.1,2.38,2.17,5.84,5.34,8.24,7.49L74.66,39.66C81.1,33,91.27,42.78,84.91,49.48L61.67,77.2a7.13,7.13,0,0,1-9.9.44C47.83,73.89,42.05,68.5,37.92,65Z"></path>
</svg>
<div>
<h1>Sucesso</h1>
<p>Voc\u00ea foi verificado com sucesso no servidor</p>
</div>
</div>
<div class="apresentation">
<h1>${guild.name}</h1>
<p>Obrigado por se verificar!</p>
<img src="${guild.icon ? `https://cdn.discordapp.com/icons/${guild.id}/${guild.icon}.png?size=256` : "https://media.discordapp.net/attachments/1208586056652562434/1254231366695125043/logo.png"}" alt="Logo" class="logo">
<button id="verifySucess" disabled style="pointer-events: none; opacity: 0.6; cursor: not-allowed;">Verificado com sucesso</button>
</div>
</div>
</main>

</body></html>
        `);
  } catch (err) {
    console.error(err);
    const detail = err?.response?.data
      ? JSON.stringify(err.response.data).slice(0, 400)
      : (err?.message || String(err));
    const envDebug = ` | client_id=${process.env.CLIENT_ID} | secret_len=${(process.env.CLIENT_SECRET || "").length} | redirect_uri=${process.env.REDIRECT_URI}`;
    return res.status(200).send(`

<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Falha na verifica\u00e7\u00e3o</title>
<style>
          body {
              font-family: 'Arial', sans-serif;
              color: white;
              text-align: center;
              margin: 0;
              height: 100vh;
              display: flex;
              justify-content: center;
              align-items: center;
              overflow: hidden;
              background: #1d1c1c;
          }

          .menu {
              background-color: #000000;
              border-radius: 10px;
              padding: 40px 20px;
              box-shadow: 0 4px 8px rgba(00, 00, 00, 0.3);
              max-width: 400px;
              position: relative;
              text-align: center;
          }
          .menu h1 {
            margin: 20px 0 10px;
            color: #ff4242;
          }
          .menu p {
            color: #ccc;
          }
          .btn {
            background-color: #4A55CC;
            color: white;
            padding: 10px 20px;
            border: none;
            border-radius: 5px;
            text-decoration: none;
            display: inline-block;
            margin-top: 15px;
            cursor: pointer;
            transition: background-color 0.5s ease;
          }
          .btn:hover {
            background-color: #4a55ffaa;
          }

          .icon {
            display: block;
            width: 80px;
            height: 80px;
            margin: 0 auto 20px;
            position: absolute;
            top: -40px;
            left: 50%;
            transform: translateX(-50%);
          }
          .icon svg {
            width: 100%;
            height: 100%;
            fill: #e50000;
          }
          .rubys {
            position: absolute;
            bottom: 30px;
            left: 50%;
            transform: translateX(-50%);
            z-index: 10;
          }

          .rubys a {
            text-decoration: none;
            color: #ffffff;
            font-size: 15px;
            font-weight: bold;
            cursor: pointer;
            transition: font-size 0.4s ease;
          }

          .rubys a:hover {
            color: #ccc;
            font-size: 18px;
          }
          @media (max-width: 600px) {
            .menu {
              width: 70%;
              padding: 40px 10px;
            }
          }
          </style>
</head>
<body>
<div class="menu">
<div class="icon">
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" version="1.1" width="256" height="256" viewBox="0 0 256 256" xml:space="preserve">
<g style="stroke: none; stroke-width: 0; stroke-dasharray: none; stroke-linecap: butt; stroke-linejoin: miter; stroke-miterlimit: 10; fill: none; fill-rule: nonzero; opacity: 1;" transform="translate(1.4065934065934016 1.4065934065934016) scale(2.81 2.81)">
<path d="M 45 90 C 20.187 90 0 69.813 0 45 C 0 20.187 20.187 0 45 0 c 24.813 0 45 20.187 45 45 C 90 69.813 69.813 90 45 90 z" style="fill: rgb(229,0,0); fill-rule: nonzero; opacity: 1;" stroke-linecap="round" />
<path d="M 45 57.469 L 45 57.469 c -1.821 0 -3.319 -1.434 -3.399 -3.252 L 38.465 23.95 c -0.285 -3.802 2.722 -7.044 6.535 -7.044 h 0 c 3.813 0 6.82 3.242 6.535 7.044 l -3.137 30.267 C 48.319 56.036 46.821 57.469 45 57.469 z" style="fill: rgb(255,255,255); fill-rule: nonzero; opacity: 1;" stroke-linecap="round" />
<circle cx="45" cy="67.67" r="5.42" style="fill: rgb(255,255,255); opacity: 1;" transform="matrix(1 0 0 1 0 0)" />
</g>
</svg>
</div>
<h1>Falha na verifica\u00e7\u00e3o</h1>
<p>N\u00e3o foi poss\u00edvel lhe verificar, entre em contato com o suporte do servidor.</p>
<p style="margin-top:16px;font-size:12px;color:#888;word-break:break-all;">[DEBUG] ${step} \u2192 ${detail}${envDebug}</p>
<button class="btn">Voltar para o Discord</button>
<script>
                  document.querySelector('.btn').addEventListener('click', function() {
                      window.location = 'https://discord.com/channels/@me';
                  });
              </script>
</div>
<script></script></body>
</html>
`);
  }
};

function parseUserAgent(userAgent) {
  const osRegex = /\(([^)]+)\)/;
  const browserRegex = /(Opera|OPR|Edg|Chrome|Safari|Firefox|MSIE|Trident).*?([\d.]+)/;

  const osMatch = userAgent.match(osRegex);
  const browserMatch = userAgent.match(browserRegex);

  if (osMatch && browserMatch) {
    const osInfo = osMatch[1].split(';');
    const os = osInfo[1]?.trim();
    const device = osInfo[2]?.trim();
    const browser = browserMatch[1] === 'Trident' || browserMatch[1] === 'MSIE' ? 'Internet Explorer' : browserMatch[1];
    const browserVersion = browserMatch[2];

    return `${os}, ${device}, ${browser} ${browserVersion}`;
  } else {
    return userAgent;
  }
}
