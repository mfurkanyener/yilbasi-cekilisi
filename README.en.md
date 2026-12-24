# Yılbaşı Çekilişi (New Year Gift Exchange)

[Türkçe](README.md) | **English**

<p align="center"><a href="https://cekilis.furkanyener.dev"><img src="docs/hosted-site.png" alt="Use it without any setup: open cekilis.furkanyener.dev" width="100%"></a></p>

> **If you use the hosted site:** it is in Turkish. To create a draw, ask for a link with the **Site yöneticisine yaz** (Write to the site owner) button [on the site](<https://cekilis.furkanyener.dev>); each link creates one draw. Names and draw records are kept there for up to 180 days, and **the site owner can see the matches**. If you do not want that, set up your own site with the steps below.

<p align="center"><img src="docs/kapak.jpg" alt="Three phone screens: the countdown to the draw, a sealed red envelope, and an opened envelope with the name of the person to buy a gift for" width="100%"></p>

An online Secret Santa style gift draw with personal invite links that opens at a set time.

> The app itself is in Turkish only. This guide gives the Turkish button names with their meaning. Times in the app are Türkiye time (UTC+3).

<p align="center">
  <img src="docs/form.jpg" alt="Form for creating a draw: participants and a couple who should not draw each other" width="24%">
  <img src="docs/sayac.jpg" alt="Countdown screen: a light is on for everyone who joined, one person is still missing" width="24%">
  <img src="docs/zarf.jpg" alt="Sealed envelope that opens when you press and hold" width="24%">
  <img src="docs/sonuc.jpg" alt="Opened envelope showing the name of the person to buy a gift for" width="24%">
</p>

<p align="center"><sub>The screens come from the app itself. The names are made up.</sub></p>

## Step by step

### 1. Try it on your computer
You need [Node.js](https://nodejs.org) 22 or later and Git.

```bash
git clone https://github.com/mfurkanyener/yilbasi-cekilisi.git
cd yilbasi-cekilisi
npm install
npm run dev
```

Open http://localhost:4173 and fill in the form. This trial runs only on your computer, and its data is gone when you stop it.

### 2. Publish your own site
You need a [Vercel](https://vercel.com) account.

1. Link the project to Vercel:
   ```bash
   npx vercel login
   npx vercel link
   ```
2. Open your project in the Vercel dashboard, add **Upstash for Redis** under **Storage** and connect it to the project. Check that `KV_REST_API_URL` and `KV_REST_API_TOKEN` appear under **Settings → Environment Variables**.
3. Choose who can create draws. One of these is enough:
   ```bash
   npx vercel env add SETUP_CODE --environment production   # enter a long random password; the form asks for it
   npx vercel env add OPEN_CREATE --environment production   # enter 1; anyone can create a draw without a password
   ```
   Without a password, creation is limited to 5 draws per hour from one connection and 200 per day for the whole site.
4. Publish:
   ```bash
   npx vercel deploy --prod
   ```

If you change one of these settings later, you need to publish again.

### 3. Create the draw
1. On the home page, enter the names (3 to 6 people), the couples who should not draw each other, and the time.
2. Press **Çekilişi oluştur** (Create the draw). The page that opens is your admin page.
3. Press **Yönetici linkini kopyala** (Copy the admin link) and save it somewhere safe. It cannot be recovered if you lose it. Do not share it with anyone.

### 4. Send the invites
1. Press **Daveti kopyala** (Copy the invite) next to each person and send it only to that person.
2. Do not open the links yourself to test them: the first device that turns on the light owns the invite.
3. Everyone should open their link in Safari or Chrome and press the **ışığımı yak** (Turn on my light) button. They should not use a messaging app's built-in browser or a private tab, because their entry is stored in that browser.
4. On your admin page, wait until everyone shows "Katıldı" (Joined).

### 5. Run the draw
1. When the time comes, everyone presses **Çek** (Draw) once on their own phone. The order does not matter, and pressing at the same moment is fine.
2. Keep the pages open until the envelopes arrive.
3. Everyone opens their envelope in private by pressing and holding the seal. They can return to it later with the same link.
4. After the gifts have been given, the admin can open the audit to check that the draw was fair. Do not open it earlier, because it makes the matches visible.

### If something goes wrong

| On screen | What to do |
|---|---|
| Bu davet başka bir cihazda açılmış (This invite was opened on another device) | Use the browser they first joined with. If they cannot find it, press **Yenile** (Renew) on the admin page and send them the new invite. Nobody else is affected |
| Bu davet yenilendi (This invite was renewed) | Open the new link that was sent |
| Saat geldi, herkes gelmedi (It is time, but not everyone is here) | The person named on screen opens their link and turns on their light |
| Zarflar mühürleniyor (The envelopes are being sealed) | The person named on screen opens the page and keeps it open |
| The draw has started and someone lost their device | The invite can no longer be renewed. Use **Yeni çekiliş aç** (Start a new draw) and send everyone a new link |

## Letting the admin take part

Tick **Ben de katılıyorum** (I am taking part too) in the form and enter your own name first. This choice cannot be changed later and every participant can see it.

- Everyone, including the admin, sees only their own envelope. No copy that the admin could read is ever created.
- The admin joins with **Kendi davetini aç** (Open your own invite) on the admin page.
- All matches and the audit open to everyone automatically at the chosen gift time.

**Limits to know about**
- **Site owner:** To open automatically, the keys are stored on the server once the draw is finished, and they are not sent to anyone before the gift time. The person who runs the site and can access its database could still technically read them earlier.
- **Gift time:** It is locked once the first person presses "Çek" (Draw).
- **Lost phone:** Not even the admin can tell someone whom they drew. Everyone should write the name down after opening their envelope.
- **Small groups:** With 3 people, or 4 people including a couple, someone who knows their own result can work out the others. At least 5 people are recommended.
- **Invite links:** The admin knows the links and could join in someone's place; that person would see the "opened on another device" message.

## Rules
Nobody draws themselves, two people never draw each other, and couples do not draw each other.
For example, five people with one couple leave 12 valid matchings, all equally likely.

## How it stays fair
- All valid matchings are encrypted, and every participant shuffles them on their own device. A single honest shuffle is enough to make the result random.
- Only its owner and the admin can read a result. The server stores only encrypted records. Different rules apply when the admin takes part: [Letting the admin take part](#letting-the-admin-take-part).
- Every shuffle carries a proof of correctness that does not reveal the order (Terelius-Wikström). A deck without a valid proof is not stored, and devices check the proofs before sending their envelope shares.
- Moves are signed, written once and cannot be changed. The server enforces the time lock.
- After the gifts, the admin opens the audit; nobody can share their key before that. Once everyone reveals their key, the draw is replayed and checked.

Limits: an incorrect envelope share is caught in the final audit, not during the draw. The admin knows and can renew the invite links, so they could join in someone's place; the real person would then see the "opened on another device" or "invite was renewed" message. You trust whoever publishes the site's code.

## Commands
- `npm run dev` starts a local server (http://localhost:4173, data kept in memory)
- `npm test` runs the tests
- `SETUP_CODE=... node scripts/create-room.js <site> <date> <cekilis.json>` creates a draw without the form (see `cekilis.ornek.json`)
- `npm run deneme` shows Deniz's and Ece's phones side by side with a made-up draw (http://localhost:4188)

## Music and personal videos

- The music is generated in `src/music.js` ("Jingle Bells", a public domain composition). Browsers may block sound until the first tap; it then starts with that tap.
- Once an envelope has been opened and closed, a "Size bir hediye var" (There is a gift for you) section appears below it if that person has a video. Otherwise nothing is shown. The video screen shows no envelope and no names.
- For couples, the video of the person listed first is watched first (Deniz, then Ece). The second one unlocks when the first has played to the end; the "Onu izledik, videomu aç" (We watched it, open mine) button is the fallback.
- `videolar/liste.json` says whose video is which (copy and edit `videolar/liste.ornek.json`, and put the videos in the same folder). To add them all, run `node scripts/video.js` and copy the address of the admin page, then run `npx vercel deploy --prod`. The script was tried on macOS. People are matched by name; if anything does not match, no file is changed.
- Videos are kept in `public/v` and are not added to git. If you publish without that folder, the videos disappear from the site too. Anyone who knows the address can open a video; the address is derived from the invite key, so it cannot be guessed.
- A new draw or a renewed invite changes the addresses, so the videos must be added again.

## License
MIT. The cryptography has not been independently audited; it is meant for draws among friends.
