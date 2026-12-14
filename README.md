# Vibe Product Engineering — DevFest Bandung 2026

Deck talk Ryo (Designer) + Esa (Engineer). React 19 + Vite 8 + Tailwind v4, 30 slide (v15).

Live: https://vibe-product-engineering.thingsbyryoo.workers.dev (presenter view: `?presenter` atau tombol **P**).

> Repo ini berisi source deck + API. Isi yang diubah lewat deck (slide tambahan, notes yang diedit, fix teks live, foto) tersimpan di D1, belum di-bake ke `src/app/deck.tsx`.

## Bahasa visual: "Figma × Terminal"

Setiap slide adalah tangkapan layar sebuah alat, bukan template presentasi.

- **Canvas (Ryo):** kanvas abu-abu `#E5E5E5`, frame putih dengan nama di atasnya, seleksi biru `#0D99FF` + ukuran, redline merah `#F24822`, kursor multiplayer (Ryo `#E0338F`, Esa `#14AE5C`, AI `#1E1E1E`).
- **Editor (Esa):** editor gelap `#1F1F1F` dengan warna sintaks default, terminal, diff, source control.
- **Split:** keduanya berdampingan; judul yang melintas pakai `mix-blend-mode: difference` sehingga hitam di sisi terang dan putih di sisi gelap.
- Warna hanya diambil dari alat aslinya. Tidak ada palet brand, panah serong, atau label mono huruf kapital.
- Font: Inter (UI alat), Funnel Sans (desain Ryo), Geist Mono (kode).

## Jalankan

```bash
pnpm install
pnpm dev        # http://localhost:8443
pnpm build      # hasil di dist/
```

## Saat presentasi

1. Buka deck di laptop, tekan **P** → jendela *Presenter view* terbuka (slide sekarang, slide berikutnya, notes, timer 30 menit, cue "Hand over to Esa/Ryo").
2. Seret jendela deck ke proyektor, tekan **F** untuk fullscreen. Kursor hilang sendiri setelah 2 detik diam.
3. Navigasi dari jendela mana saja: kedua jendela selalu di slide yang sama.
4. Timer mulai otomatis saat pindah dari slide 1. **T** = pause/lanjut.

Shortcut lain: ← → / Space, Home/End, G (semua slide), N (notes di jendela yang sama), ? (bantuan).

## Screenshot slide 14 ("The outputs")

Pilih salah satu:

- **Upload di browser** (slide 14, sebelum fullscreen). Tersimpan di browser itu (IndexedDB), tetap ada setelah reload, dan ikut tampil di presenter view. Lakukan di laptop & browser yang dipakai presentasi.
- **Ikut di build:** taruh `ryo.png` dan `esa.png` (atau .jpg/.webp) di `src/imports/outputs/`, lalu `pnpm build`. Ini paling aman untuk panggung.

## Edit canvas (ala Canva / Figma)

Tombol **Edit canvas** di header (atau tekan **E**) membuka editor di atas slide yang sedang dibuka, untuk **semua slide**:

- **Klik** elemen apa pun (judul, mock Figma/terminal, tombol, foto) untuk memilihnya; **drag** untuk memindahkan, dengan smart guide merah ke tepi/tengah slide dan elemen tambahan (tahan ⌘/Ctrl untuk tanpa snap, ⇧ untuk lurus). Handle sudut = scale (elemen slide) atau resize (elemen tambahan; gambar tetap proporsional), handle bulat di bawah = rotate (⇧ = kelipatan 15°). Panah = geser 0,1 (⇧ = 1). **⇧Enter** / *Select group* memilih grup di sekitarnya, *Select inside* masuk ke dalamnya.
- **Double-click** teks untuk mengetik langsung di canvas (⌘Enter / Esc selesai).
- **Copy / paste / duplicate:** ⌘C, ⌘X, ⌘V (juga ke slide lain, dan antar tab di browser yang sama), ⌘D, atau **tahan ⌥/Alt sambil drag** untuk menarik salinannya. Teks milik slide disalin jadi text box yang bisa diedit (font, ukuran, warna, spasi huruf sama); gambar, ikon dan grup disalin sebagai *live copy* yang ikut desain aslinya.
- **Multi-select:** ⇧-click, atau drag di area kosong (marquee); ⌘A memilih semua elemen tambahan. Drag/panah/Delete berlaku untuk semuanya, plus **align** (kiri/tengah/kanan/atas/tengah/bawah) ke sesama pilihan, atau ke slide kalau cuma satu.
- **Klik kanan** untuk menu: Edit text, Copy, Cut, Paste, Duplicate, urutan layer (⌘] / ⌘[ ke depan/belakang), Select group, Back to original, Delete/Hide.
- **Tambah:** Text (**T**), Image placeholder, Shape (**R** kotak, **O** elips). Placeholder diisi dengan drop foto ke slide, paste (⌘V), atau *Upload image*; foto juga bisa menggantikan gambar yang ada di slide.
- **Font:** pilih font deck (Funnel Sans, Inter, Geist Mono), Google Fonts (daftar + ketik nama font apa pun), atau **upload file font** (.woff2/.woff/.ttf/.otf, maks 1,4 MB; atau drop file font ke slide). Font yang ditambahkan tersimpan untuk semua orang.
- Panel kanan: posisi/ukuran dalam px slide 1920×1080, rotate, opacity, ukuran/weight/warna/rata teks, fill/radius, urutan layer (Front/Up/Down/Back), Duplicate/Copy, hapus. **Delete** pada elemen slide = sembunyikan (bisa dimunculkan lagi lewat *Show hidden*). ⌘Z / ⇧⌘Z undo/redo.
- **Tampilan lama aman:** slide tetap dirender dari `deck.tsx`; edit disimpan sebagai lapisan terpisah per slide (perubahan elemen slide + elemen tambahan), jadi slide tanpa edit tampil persis seperti sebelumnya (dicek pixel per pixel, 28 slide v15), dan **Reset slide to original** / *Original* per elemen mengembalikannya.
- Tersimpan untuk semua (D1 `canvas`, `canvas_images`, `canvas_fonts`), langsung muncul di deck lain lewat bridge, di presenter view, thumbnail, dan estimasi waktu. Build preview tanpa server: `VITE_CANVAS_LOCAL=1` atau `?canvas=local` (tersimpan di browser saja).
- Elemen slide dikenali dari posisinya di DOM slide + nama tag. Kalau `deck.tsx` untuk slide itu diubah, edit lama bisa tidak cocok lagi (dilewati, bukan salah tempat): minta Claude "bake canvas" dulu sebelum mengubah source slide itu.
- Kode: `src/app/canvas.ts` (model, simpan, terapkan ke DOM), `src/app/CanvasLayers.tsx` (elemen tambahan + live copy), `src/app/CanvasEditor.tsx`; API `/canvas`, `/canvas/:slide`, `/canvas/images`, `/canvas/fonts`.

## Review bareng (komentar per slide)

Ada dua tempat komentar, dari source yang sama:

**1. Deck di Worker (utama)** — https://vibe-product-engineering.thingsbyryoo.workers.dev
- Tombol **Comments** (atau tekan **C**) membuka panel. Isi nama sekali (Ryo / Esa / nama lain), lalu klik titik mana pun di slide untuk pin komentar. Composer punya dua tombol: **Post** (⌘/Ctrl+Enter) dan **Post & fix** (kirim, lalu AI langsung mengusulkan perbaikan teks; kalau bukan perubahan teks, thread otomatis masuk antrean Claude).
- Klik pin (atau thread di panel) membuka thread **langsung di slide**, sebagai popover di samping pin, sama seperti composer. Semua aksi berupa tombol: **Fix now**, **Resolve/Reopen**, **Revert fix**, **Ask Claude**, **Delete**. Popover selalu muat di dalam slide, jadi tombol tidak pernah terpotong.
- Thread bisa dibalas, di-*Resolve*/*Reopen* oleh siapa saja, dan dihapus hanya dari browser yang menulisnya.
- **Live:** komentar orang lain muncul tanpa refresh. Kalau panel tertutup (atau komentarnya di slide lain), muncul notifikasi "Esa commented on slide 7" dengan tombol View. Status koneksi ada di kepala panel: ● Live / Reconnecting….
- Pin dan panel tidak pernah muncul saat **Present**/fullscreen.
- Kode: `src/app/review.ts` (hook + API client), `src/app/Review.tsx` (pin, composer, panel).

**Fix now (langsung, untuk teks).** Di thread pada slide yang sedang dibuka, klik **Fix now**. AI (Workers AI di API) membaca thread, teks slide, dan speaker notes, lalu mengusulkan perubahan teks. Usulan langsung tampil di slide kamu saja (preview). Klik **Apply for everyone**: teks berubah di layar semua orang dalam hitungan milidetik, Claude membalas "Fixed live (applied by …)", dan thread di-resolve. **Revert fix** (centang Resolved untuk melihat thread-nya) mengembalikan teks asli. Fix now juga bisa **menambah slide**: komentar seperti "tambahin 2 slide perkenalan" menghasilkan usulan slide baru (template Statement / Title + points, maks 3) dengan preview kecil di thread; Apply menambahkannya tepat setelah slide itu untuk semua orang, dan Revert menghapusnya lagi. Kalau komentarnya butuh perubahan layout/visual, hapus/pindah slide, AI menjawab "Needs Claude" dan menawarkan **Ask Claude**.
- Cara kerjanya: override disimpan di D1 (`overrides`: string asli yang terlihat → string baru, atau seluruh speaker notes per slide) dan diterapkan ke DOM slide (`src/app/overrides.ts`, `SlideFrame`), juga di presenter view dan panel notes. Override di-cache di browser, jadi tetap tampil kalau wifi venue putus.
- Override bersifat sementara: saat "fix antrean", Claude memindahkannya ke `deck.tsx` lalu menghapusnya (`DELETE /overrides?id=`). Sebelum hari-H, minta Claude "bake override" supaya semuanya masuk build.
- Batas: 6 permintaan AI per menit per browser, 300 per hari. Workers AI memakai kuota gratis akun Cloudflare (10k neurons/hari). Model `@cf/meta/llama-3.3-70b-instruct-fp8-fast`, cadangan `@cf/meta/llama-3.1-8b-instruct`; bisa diganti lewat variable `AI_MODEL`.
- Tes lokal tanpa AI: `npx wrangler dev --local --port 8787 --var FAKE_AI:1`.

**Fix dengan Claude.** Antrean ini dicek Claude **tiap 10 menit** selama sesi Cowork-nya aktif (pengingat terjadwal di sesi itu; butuh Mac + app Claude menyala, deploy lewat Chrome). Di luar itu, bilang "fix antrean" di Cowork. Di thread mana pun (lama atau baru) ada aksi **Ask Claude to fix**, dan di composer ada kotak centang **Ask Claude to fix this**. Thread masuk antrean ("Queued for Claude", kepala panel menampilkan "N for Claude"). Lalu di Cowork bilang **"fix antrean"**, dan Claude akan:
1. membaca semua thread `fix = queued` beserta balasannya (GET `/comments`, lewat browser di domain deck);
2. mengubah source deck (`src/app/deck.tsx`: teks, layout, notes, apa pun), build, dan cek screenshot;
3. deploy (Worker → New deployment → upload zip `dist`);
4. membalas di thread sebagai **Claude** ("Fixed in vN: …") lalu `PATCH {fix: "done", resolved: true}`. Thread yang masih butuh keputusan dibalas dengan pertanyaan dan dibiarkan terbuka (`fix: "done"` tanpa resolve).

Semua orang yang membuka deck langsung melihat badge "Fixed by Claude", balasan Claude, dan notifikasi lewat bridge. **Cancel fix** mengeluarkan thread dari antrean.

**Speaker notes bisa diedit.** Panel notes (**N**) dan presenter view punya tombol **Edit notes** → **Save notes** (⌘/Ctrl+Enter). Tersimpan untuk semua orang (override `note` di D1) dan langsung muncul di presenter view. **Reset to original** mengembalikan notes dari source.

**Add slide.** Tombol **+ Add slide** di footer menambah slide tepat setelah slide yang sedang dibuka. Pilih template (**Statement** atau **Title + points**, maks 6 poin), label kecil, headline, siapa yang bicara, dan speaker notes, dengan preview live. Slide tersimpan di D1 (`slides`), langsung muncul di semua deck dan presenter view, di-cache di browser (tetap tampil offline), dan masuk ke chapter slide sebelumnya. Slide tambahan bisa diberi **foto** (Edit slide → Add photo: JPG/PNG/WebP, di-resize ke maks 1400 px di browser, disimpan di D1 `slide_images`, tampil di kanan slide sebagai tile abu-abu muda dengan blend multiply supaya foto berlatar putih tidak "melayang", dan di-cache browser). Slide tambahan bisa diubah atau dihapus lewat **Edit slide** di footer (hapus slide = komentarnya ikut terhapus). Komentar, Fix now, dan notes berlaku seperti slide biasa. Sebelum hari-H, minta Claude "bake slide baru" supaya masuk `deck.tsx`.

**Estimasi waktu (T).** Panel **Timing** (tombol jam di footer atau tekan **T**) memperkirakan durasi talk dari speaker notes dan isi slide: kata di notes ÷ pace × gaya notes (Script ×1 / Cues ×2 / Keywords ×3), + 0,2 dtk per kata di slide (maks 30 dtk), + 8 dtk per screenshot, + 5 dtk pindah slide. Isinya total vs slot 30:00 (sisa/lebih), bar per slide berwarna pembicara, total per pembicara, per chapter, dan per slide (tag "Long" > 2:30, "Thin notes" < 10 kata). Kata di slide dihitung dari slide yang dirender (`SlideMeter`), jadi fix teks, notes yang diedit, dan slide tambahan ikut terhitung. Footer menampilkan estimasi slide aktif (≈1:31). Presenter view: "0:42 / ≈1:05" untuk slide aktif dan **finish ≈ mm:ss** (waktu berjalan + sisa estimasi), hijau/kuning/merah terhadap 30:00. Pengaturan pace & gaya notes tersimpan per browser dan diikuti presenter view. Kode: `src/app/timing.ts`, `src/app/Timing.tsx`.

**Notifikasi email.** Setiap perubahan (komentar, balasan, resolve/reopen, antre ke Claude, balasan Claude, fix live/revert, slide/notes/foto) dikirim API ke hub (Durable Object), yang menunggu ±90 dtk sepi (maks 5 menit) lalu mengirim satu email ringkasan per orang lewat Cloudflare Email Service (binding `MAILER`, dari `deck@viref.space`, domain Email Routing). Perubahan oleh orang itu sendiri tidak dikirim ke dia. Penerima: variable `NOTIFY_TO` di Worker API (JSON `{"Nama":"email"}`, diset di Settings → Variables and Secrets, tidak disimpan di repo); di paket Workers gratis penerima harus **destination address terverifikasi** (Email Routing → Destination addresses). Tiap alamat dapat email "Deck notifications are on" sekali. Link di email membuka slide + thread (`?slide=&thread=`). Matikan dengan variable `NOTIFY=off`.

**2. Claude Artifact** — tombol **Comment** bawaan claude.ai, pin per slide (`src/app/comments.ts`). Build pakai path relatif: `npx vite build --base ./ --outDir dist-artifact`.

## Backend komentar (`/api`) + live bridge

```
browser A ──WebSocket──┐
browser B ──WebSocket──┤  CommentsHub (Durable Object) = "bridge"
                       │        ▲ sinyal {"type":"changed"}
POST/PATCH/DELETE ──► Worker API ──► D1 (simpan) ──┘
```

- Worker **vibe-product-engineering-api** (`api/worker.js`):
  - **D1** `vibe-product-engineering-comments` (binding `DB`) menyimpan komentar (`comments`), antrean fix (`fixes`), fix teks live dan notes (`overrides`), slide tambahan (`slides`), pemakaian AI (`ai_calls`), dan angka versi (`meta`). Tabel dibuat otomatis.
  - **Workers AI** (binding `AI`) untuk usulan Fix now.
  - **Durable Object** `CommentsHub` (binding `HUB`) adalah bridge. Setiap deck yang terbuka menyambung ke `/live` lewat WebSocket. Setiap ada tulis (komentar, balasan, resolve, hapus), API menyimpan ke D1, menaikkan angka versi, lalu bridge mendorong `{"type":"changed"}` ke semua deck. Deck langsung memuat ulang daftar komentar (lokal: <100 ms).
  - Sinyal tidak membawa isi komentar, jadi `/live` tidak perlu kunci. Koneksi dicek dari Origin (hanya domain deck + localhost). Koneksi yang diam tidak memakan biaya (WebSocket Hibernation), dan ping dijawab otomatis.
- Cadangan: kalau WebSocket putus, deck menyambung ulang (1→20 dtk) dan sementara itu cek `GET /changes` (1 baris) tiap 4 dtk, atau 20 dtk kalau 3 menit tidak ada input. Saat tersambung, cek cadangan hanya tiap 60 dtk. Tab tersembunyi tidak mengecek, dan saat Present semuanya dimatikan.
- Endpoint: `GET /comments[?slide=id]` (setiap thread membawa `fix`), `POST /comments` (`fix: true` = langsung masuk antrean), `PATCH /comments/:id` (`{resolved}` dan/atau `{fix: "queued"|"done"|null}`), `DELETE /comments/:id`, `POST /fix` (usulan AI, tidak menyimpan), `GET|POST /overrides`, `DELETE /overrides?thread=|id=`, `GET|POST /slides`, `PATCH|DELETE /slides/:id`, `GET|POST|DELETE /slides/:id/image` (GET publik, cache immutable via `?v=`), `GET /changes`, `GET /live` (WebSocket). `GET /overrides` dan `GET /slides` tidak butuh review key karena deck membacanya. Header `x-client-id` = id acak per browser (localStorage), dipakai untuk izin hapus; tidak pernah dikirim balik.
- Batas: 15 komentar/menit per browser, 2000 karakter per komentar, 500 koneksi live.
- **Kunci opsional:** tambah secret `REVIEW_KEY` di Worker API (Settings → Variables and Secrets).
- **Deploy API:** `cd api && npx wrangler@4 login && npx wrangler@4 deploy`. Deploy pertama dengan wrangler wajib karena membuat Durable Object (migration `v1`); dashboard tidak bisa. (Sudah dilakukan 10 Nov; bridge aktif, panel menampilkan ● Live.) `keep_vars: true` menjaga variable yang diset di dashboard. Setelah itu, mengganti kode bisa juga lewat dashboard → Edit code.
- Lokal: `cd api && npx wrangler dev --local --port 8787`, lalu `VITE_COMMENTS_API=http://localhost:8787 pnpm dev`.

## Deploy ke Cloudflare Worker

- **Dashboard:** `pnpm build`, lalu Workers & Pages → Create → upload folder/zip `dist` (atau New deployment di Worker yang sudah ada).
- **CLI:** `pnpm build && npx wrangler deploy` (pakai `wrangler.jsonc`, nama Worker `vibe-product-engineering`).

Presenter view memakai `?presenter` di URL yang sama, jadi tidak perlu route tambahan. Font sudah self-hosted (Fontsource), deck tetap rapi walau wifi venue putus setelah halaman terbuka.

## Struktur

- `src/app/ui.tsx` — komponen alat: `Canvas`, `Frame`, `Selected`, `Measure`, `Cursor`, `Editor`, `CodeLines` (+ highlighter), `Terminal`, `Window`
- `src/app/deck.tsx` — data slide + notes + speaker, semua layout slide, `SlideFrame`
- `src/app/App.tsx` — jendela deck (kontrol, fullscreen, overview, upload)
- `src/app/Presenter.tsx` — presenter view
- `src/app/sync.ts` — sinkron slide antar jendela (BroadcastChannel)
- `src/app/outputs.ts` — screenshot slide 14 (IndexedDB + file di `src/imports/outputs/`)
- `src/imports/people/` (foto `ryo`, `esa`) dan `src/imports/logos/` — slide perkenalan "Hi, I'm …". Logo dicari dari nama file (`nd-studio`, `riung-connect`, `find-ur-spark`, `menolak-ngantor`, `bandlab`; .svg/.webp/.png/.jpg). Tanpa file, nama tempatnya ditulis sebagai teks.
- `src/app/review.ts`, `src/app/Review.tsx` — komentar di deck (backend sendiri)
- `src/app/overrides.ts` — fix teks live (Fix now) + cache
- `src/app/api.ts` — alamat API + `apiCall` (client id, review key)
- `src/app/edits.ts`, `src/app/Editing.tsx` — slide tambahan (store, cache, editor) + edit speaker notes
- `src/app/comments.ts` — komentar versi Artifact
- `api/` — Worker API komentar + konfigurasi D1
