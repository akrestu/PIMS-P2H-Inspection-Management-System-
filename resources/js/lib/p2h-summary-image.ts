/**
 * Gambar ringkasan harian P2H (PNG) untuk dibagikan di grup WhatsApp.
 * Mengikuti design system MyWahana (resources/css/app.css, tema terang):
 * hero foto gunung seperti Dashboard, kartu KPI seperti komponen Kpi dashboard,
 * lalu grid unit Sudah/Belum P2H (temuan ditandai) dan daftar unit BD.
 * Digambar dengan Canvas 2D agar tidak butuh library screenshot.
 */

export interface SummaryImageUnit {
    no_unit: string;
    /** 'AA' bila ada temuan kritis, 'temuan' bila ada temuan biasa */
    temuan?: 'AA' | 'temuan' | null;
    /** Belum P2H: jumlah hari berturut-turut, null = >30 hari */
    hari?: number | null;
}

export interface SummaryImageBd {
    no_unit: string;
    status: string;
    hari: number | null;
    penyebab: string | null;
}

export interface SummaryImageKpi {
    label: string;
    value: string;
    /** Satuan kecil di samping angka, mis. "/ 24" */
    unit?: string;
    sub?: string;
    /** Warna angka (prop tone Kpi dashboard) */
    tone?: 'default' | 'warning' | 'danger';
    /** Warna keterangan (prop subTone Kpi dashboard) */
    subTone?: 'muted' | 'warning' | 'danger' | 'success';
    icon: 'check' | 'clock' | 'alert' | 'x';
}

export interface SummaryImageData {
    title: string;
    /** Baris kecil di atas judul hero: tanggal · site */
    meta: string;
    /** Baris di bawah judul hero */
    caption: string;
    kpis: SummaryImageKpi[];
    sudah: SummaryImageUnit[];
    belum: SummaryImageUnit[];
    bd: SummaryImageBd[];
    footer: string;
}

/** Token tema terang MyWahana (resources/css/app.css) */
const T = {
    background: '#F7F6F2',
    card: '#FFFFFF',
    foreground: '#141414',
    muted: '#F1EEE6',
    muted2: '#FBFAF7',
    mutedForeground: '#5F5A51',
    border: '#E7E3DA',
    brandSoft: '#FDF6D8',
    success: '#1F6B3F',
    successSoft: '#E3F3E8',
    warning: '#8A5300',
    warningSoft: '#FDF0D5',
    danger: '#A3261B',
    dangerSoft: '#FBE4E1',
};

const FONT =
    '"Plus Jakarta Sans Variable", "Plus Jakarta Sans", ui-sans-serif, system-ui, sans-serif';
const HERO_IMG = '/images/hero-mountain.jpg';

// Ukuran ±1,5× ukuran web agar tetap terbaca saat gambar diperkecil di WhatsApp
const W = 1080;
const PAD = 40;
const INNER = W - PAD * 2;
const GAP = 18;
const R_CARD = 30; // --radius-xl 20px
const R_HERO = 42; // --radius-2xl 28px
const R_ITEM = 18; // --radius-md 12px
const CHIP_COLS = 4;
const CHIP_H = 58;
const CHIP_GAP = 12;
const BD_H = 92;
const HERO_H = 336; // min-h-56
const KPI_H = 186;

const f = (size: number, weight = 500) => `${weight} ${size}px ${FONT}`;

export async function drawSummaryImage(
    data: SummaryImageData,
): Promise<HTMLCanvasElement> {
    // Pastikan font & foto hero siap sebelum digambar
    await Promise.all(
        [500, 600, 700, 800].map((w) => document.fonts.load(f(20, w))),
    ).catch(() => undefined);
    const hero = await loadImage(HERO_IMG);

    const rows = (n: number) => Math.max(1, Math.ceil(n / CHIP_COLS));
    const sectionH = (n: number) =>
        86 + rows(n) * (CHIP_H + CHIP_GAP) - CHIP_GAP + 30;
    const bdSectionH = 86 + Math.max(1, data.bd.length) * (BD_H + 12) - 12 + 30;
    const height =
        PAD +
        HERO_H +
        GAP +
        KPI_H +
        GAP +
        sectionH(data.sudah.length) +
        GAP +
        sectionH(data.belum.length) +
        GAP +
        bdSectionH +
        28 +
        84 +
        PAD;

    const scale = 2;
    const canvas = document.createElement('canvas');
    canvas.width = W * scale;
    canvas.height = height * scale;
    const ctx = canvas.getContext('2d')!;
    ctx.scale(scale, scale);
    ctx.textBaseline = 'middle';

    ctx.fillStyle = T.background;
    ctx.fillRect(0, 0, W, height);

    // ── Hero (sama dengan Dashboard desktop) ─────────────────────────────────
    let y = PAD;
    ctx.save();
    rr(ctx, PAD, y, INNER, HERO_H, R_HERO);
    ctx.clip();

    if (hero) {
        drawCover(ctx, hero, PAD, y, INNER, HERO_H, 0.6, 0.64); // object-[60%_64%]
    } else {
        ctx.fillStyle = '#3b3a36';
        ctx.fillRect(PAD, y, INNER, HERO_H);
    }

    // bg-gradient-to-b from-transparent from-40% to-black/60
    const g = ctx.createLinearGradient(0, y, 0, y + HERO_H);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.4, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,0,0,0.6)');
    ctx.fillStyle = g;
    ctx.fillRect(PAD, y, INNER, HERO_H);
    ctx.restore();

    const hx = PAD + 48;
    const textMax = INNER - 96;
    ctx.fillStyle = '#ffffff';
    ctx.font = f(20, 500);
    ctx.fillText(fit(ctx, data.meta, textMax), hx, y + HERO_H - 136);
    ctx.font = f(50, 800);
    ctx.fillText(fit(ctx, data.title, textMax), hx, y + HERO_H - 88);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = f(20, 500);
    ctx.fillText(fit(ctx, data.caption, textMax), hx, y + HERO_H - 40);
    y += HERO_H + GAP;

    // ── KPI (komponen Kpi dashboard) ─────────────────────────────────────────
    const kw = (INNER - GAP * (data.kpis.length - 1)) / data.kpis.length;
    data.kpis.forEach((k, i) => {
        const x = PAD + i * (kw + GAP);
        const px = x + 27; // p-[18px]
        card(ctx, x, y, kw, KPI_H, R_CARD);

        const [iconBg, iconFg] = {
            check: [T.brandSoft, T.foreground],
            clock: [T.warningSoft, T.warning],
            x: [T.dangerSoft, T.danger],
            alert: [T.muted, T.foreground],
        }[k.icon];
        ctx.fillStyle = iconBg;
        rr(ctx, px, y + 27, 42, 42, 15);
        ctx.fill();
        drawIcon(ctx, k.icon, px + 21, y + 48, iconFg);

        ctx.fillStyle = T.mutedForeground;
        ctx.font = f(17, 700);
        ctx.fillText(
            fit(ctx, spaced(k.label.toUpperCase()), kw - 54 - 54),
            px + 54,
            y + 48,
        );

        ctx.fillStyle =
            k.tone === 'danger'
                ? T.danger
                : k.tone === 'warning'
                  ? T.warning
                  : T.foreground;
        ctx.font = f(48, 800);
        ctx.textBaseline = 'alphabetic';
        ctx.fillText(k.value, px, y + 124);

        if (k.unit) {
            const vw = ctx.measureText(k.value).width;
            ctx.fillStyle = T.mutedForeground;
            ctx.font = f(24, 500);
            ctx.fillText(k.unit, px + vw + 4, y + 124);
        }

        ctx.textBaseline = 'middle';

        if (k.sub) {
            const st = k.subTone ?? 'muted';
            ctx.fillStyle = {
                muted: T.mutedForeground,
                warning: T.warning,
                danger: T.danger,
                success: T.success,
            }[st];
            ctx.font = f(19, st === 'muted' ? 500 : 600);
            ctx.fillText(fit(ctx, k.sub, kw - 54), px, y + 154);
        }
    });
    y += KPI_H + GAP;

    // ── Grid unit Sudah / Belum P2H ───────────────────────────────────────────
    const chipW = (INNER - 56 - CHIP_GAP * (CHIP_COLS - 1)) / CHIP_COLS;
    const section = (
        title: string,
        units: SummaryImageUnit[],
        kind: 'sudah' | 'belum',
    ) => {
        const h = sectionH(units.length);
        card(ctx, PAD, y, INNER, h, R_CARD);
        sectionTitle(ctx, PAD + 28, y + 44, title, units.length);

        const gy = y + 86;

        if (units.length === 0) {
            ctx.fillStyle = T.mutedForeground;
            ctx.font = f(20, 500);
            ctx.fillText(
                kind === 'belum'
                    ? 'Semua unit sudah P2H'
                    : 'Belum ada unit yang P2H',
                PAD + 28,
                gy + CHIP_H / 2,
            );
        }

        units.forEach((u, i) => {
            const cx = PAD + 28 + (i % CHIP_COLS) * (chipW + CHIP_GAP);
            const cy = gy + Math.floor(i / CHIP_COLS) * (CHIP_H + CHIP_GAP);
            const mid = cy + CHIP_H / 2 + 1;

            let fill = T.successSoft;
            let text = T.foreground;
            let tag: { label: string; bg: string } | null = null;
            let check = kind === 'sudah';

            if (kind === 'sudah' && u.temuan === 'AA') {
                fill = T.dangerSoft;
                check = false;
                tag = { label: '⚠ AA', bg: T.danger };
            } else if (kind === 'sudah' && u.temuan) {
                fill = T.warningSoft;
                check = false;
                tag = { label: '⚠ Temuan', bg: T.warning };
            } else if (kind === 'belum') {
                const lama = u.hari === null || (u.hari ?? 1) >= 2;
                fill = lama ? T.dangerSoft : T.muted;
                text = lama ? T.danger : T.foreground;
                tag = lama
                    ? {
                          label:
                              u.hari === null ? '>30 hari' : `${u.hari} hari`,
                          bg: T.danger,
                      }
                    : null;
            }

            ctx.fillStyle = fill;
            rr(ctx, cx, cy, chipW, CHIP_H, R_ITEM);
            ctx.fill();

            let rightW = 0;

            if (tag) {
                ctx.font = f(15, 700);
                const tw = ctx.measureText(tag.label).width + 18;
                const tx = cx + chipW - tw - 10;
                ctx.fillStyle = tag.bg;
                rr(ctx, tx, cy + CHIP_H / 2 - 14, tw, 28, 14);
                ctx.fill();
                ctx.fillStyle = '#ffffff';
                ctx.fillText(tag.label, tx + 9, mid);
                rightW = tw + 10;
            } else if (check) {
                drawIcon(
                    ctx,
                    'check',
                    cx + chipW - 26,
                    cy + CHIP_H / 2,
                    T.success,
                );
                rightW = 36;
            }

            ctx.fillStyle = text;
            ctx.font = f(21, 700);
            ctx.fillText(
                fit(ctx, u.no_unit, chipW - 32 - rightW),
                cx + 18,
                mid,
            );
        });
        y += h + GAP;
    };

    section('Sudah P2H', data.sudah, 'sudah');
    section('Belum P2H', data.belum, 'belum');

    // ── Unit BD ───────────────────────────────────────────────────────────────
    card(ctx, PAD, y, INNER, bdSectionH, R_CARD);
    sectionTitle(
        ctx,
        PAD + 28,
        y + 44,
        'Unit BD / Tidak Ready',
        data.bd.length,
    );
    let by = y + 86;

    if (data.bd.length === 0) {
        ctx.fillStyle = T.mutedForeground;
        ctx.font = f(20, 500);
        ctx.fillText('Tidak ada unit BD', PAD + 28, by + 30);
    }

    data.bd.forEach((b) => {
        const bx = PAD + 28;
        const bw = INNER - 56;
        ctx.fillStyle = T.muted2;
        rr(ctx, bx, by, bw, BD_H, R_ITEM);
        ctx.fill();
        ctx.strokeStyle = T.border;
        ctx.lineWidth = 1.5;
        ctx.stroke();

        // Ikon status (gaya ikon KPI)
        ctx.fillStyle = T.dangerSoft;
        rr(ctx, bx + 18, by + BD_H / 2 - 24, 48, 48, 15);
        ctx.fill();
        drawIcon(ctx, 'x', bx + 42, by + BD_H / 2, T.danger);

        // Lama BD di kanan
        const daysW = 150;
        ctx.textAlign = 'right';
        ctx.fillStyle = T.danger;
        ctx.font = f(34, 800);
        ctx.fillText(
            b.hari === null ? '—' : b.hari === 0 ? 'Baru' : String(b.hari),
            bx + bw - 24,
            by + 36,
        );
        ctx.fillStyle = T.mutedForeground;
        ctx.font = f(14, 700);
        ctx.fillText(
            spaced(b.hari === 0 ? 'HARI INI' : 'HARI BD'),
            bx + bw - 24,
            by + 66,
        );
        ctx.textAlign = 'left';

        const tx = bx + 84;
        ctx.fillStyle = T.foreground;
        ctx.font = f(23, 800);
        const name = fit(ctx, b.no_unit, 300);
        ctx.fillText(name, tx, by + 32);
        const nw = ctx.measureText(name).width;
        ctx.font = f(14, 700);
        const sw = ctx.measureText(b.status).width + 20;
        ctx.fillStyle = T.dangerSoft;
        rr(ctx, tx + nw + 12, by + 19, sw, 26, 13);
        ctx.fill();
        ctx.fillStyle = T.danger;
        ctx.fillText(b.status, tx + nw + 22, by + 33);

        ctx.fillStyle = T.mutedForeground;
        ctx.font = f(18, 500);
        ctx.fillText(
            fit(
                ctx,
                b.penyebab || 'Penyebab belum diisi',
                bw - 84 - daysW - 24,
            ),
            tx,
            by + 64,
        );
        by += BD_H + 12;
    });
    y += bdSectionH + 28;

    // ── Legenda & footer ──────────────────────────────────────────────────────
    let lx = PAD + 4;
    const legend: { label: string; mark: (x: number) => number }[] = [
        {
            label: 'Layak',
            mark: (x) => (
                drawIcon(ctx, 'check', x + 12, y + 16, T.success),
                26
            ),
        },
        {
            label: 'Ada temuan',
            mark: (x) => pill(ctx, x, y + 16, '⚠ Temuan', T.warning),
        },
        {
            label: 'Temuan kritis',
            mark: (x) => pill(ctx, x, y + 16, '⚠ AA', T.danger),
        },
        {
            label: 'Belum P2H berturut-turut',
            mark: (x) => pill(ctx, x, y + 16, 'n hari', T.danger),
        },
    ];
    legend.forEach((item) => {
        const mw = item.mark(lx);
        ctx.fillStyle = T.mutedForeground;
        ctx.font = f(16, 500);
        ctx.fillText(item.label, lx + mw + 8, y + 16);
        lx += mw + 8 + ctx.measureText(item.label).width + 26;
    });
    ctx.fillStyle = T.mutedForeground;
    ctx.font = f(15, 500);
    ctx.fillText(fit(ctx, data.footer, INNER), PAD + 4, y + 58);

    return canvas;
}

/** Bagikan gambar lewat menu share (HP); bila tidak didukung, unduh file PNG. */
export async function shareSummaryImage(
    canvas: HTMLCanvasElement,
    filename: string,
): Promise<'shared' | 'downloaded' | 'cancelled'> {
    const blob = await new Promise<Blob | null>((r) =>
        canvas.toBlob(r, 'image/png'),
    );

    if (!blob) {
        throw new Error('Gagal membuat gambar');
    }

    const file = new File([blob], filename, { type: 'image/png' });

    if (navigator.canShare?.({ files: [file] })) {
        try {
            await navigator.share({ files: [file] });

            return 'shared';
        } catch (e) {
            if ((e as DOMException).name === 'AbortError') {
                return 'cancelled';
            }
            // Share gagal karena alasan lain → lanjut unduh
        }
    }

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);

    return 'downloaded';
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function loadImage(src: string): Promise<HTMLImageElement | null> {
    return new Promise((resolve) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = src;
    });
}

/** Setara object-fit: cover + object-position (px, py dalam 0..1). */
function drawCover(
    ctx: CanvasRenderingContext2D,
    img: HTMLImageElement,
    x: number,
    y: number,
    w: number,
    h: number,
    px: number,
    py: number,
) {
    const s = Math.max(w / img.naturalWidth, h / img.naturalHeight);
    const sw = w / s;
    const sh = h / s;
    ctx.drawImage(
        img,
        (img.naturalWidth - sw) * px,
        (img.naturalHeight - sh) * py,
        sw,
        sh,
        x,
        y,
        w,
        h,
    );
}

function rr(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number | number[],
) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
}

/** Kartu: bg-card + shadow-sm (--shadow-1) */
function card(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
) {
    ctx.save();
    ctx.shadowColor = 'rgba(20,20,20,0.06)';
    ctx.shadowBlur = 4;
    ctx.shadowOffsetY = 2;
    ctx.fillStyle = T.card;
    rr(ctx, x, y, w, h, r);
    ctx.fill();
    ctx.restore();
}

function sectionTitle(
    ctx: CanvasRenderingContext2D,
    x: number,
    mid: number,
    title: string,
    count: number,
) {
    ctx.fillStyle = T.foreground;
    ctx.font = f(24, 700);
    ctx.fillText(title, x, mid);
    const tw = ctx.measureText(title).width;
    ctx.font = f(17, 700);
    const cw = ctx.measureText(String(count)).width + 24;
    ctx.fillStyle = T.muted;
    rr(ctx, x + tw + 12, mid - 16, cw, 32, 16);
    ctx.fill();
    ctx.fillStyle = T.foreground;
    ctx.fillText(String(count), x + tw + 24, mid + 1);
}

/** Pill berwarna untuk legenda; mengembalikan lebarnya. */
function pill(
    ctx: CanvasRenderingContext2D,
    x: number,
    mid: number,
    label: string,
    bg: string,
): number {
    ctx.font = f(14, 700);
    const w = ctx.measureText(label).width + 18;
    ctx.fillStyle = bg;
    rr(ctx, x, mid - 13, w, 26, 13);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillText(label, x + 9, mid + 1);

    return w;
}

/** Ikon garis sederhana bergaya lucide (check, clock, alert-triangle, x). */
function drawIcon(
    ctx: CanvasRenderingContext2D,
    name: SummaryImageKpi['icon'],
    cx: number,
    cy: number,
    color: string,
) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();

    if (name === 'check') {
        ctx.moveTo(cx - 8, cy);
        ctx.lineTo(cx - 2.5, cy + 6);
        ctx.lineTo(cx + 9, cy - 7);
    } else if (name === 'x') {
        ctx.moveTo(cx - 7, cy - 7);
        ctx.lineTo(cx + 7, cy + 7);
        ctx.moveTo(cx + 7, cy - 7);
        ctx.lineTo(cx - 7, cy + 7);
    } else if (name === 'clock') {
        ctx.arc(cx, cy, 10, 0, Math.PI * 2);
        ctx.moveTo(cx, cy - 6);
        ctx.lineTo(cx, cy);
        ctx.lineTo(cx + 5, cy + 3);
    } else {
        ctx.moveTo(cx, cy - 10);
        ctx.lineTo(cx + 11, cy + 9);
        ctx.lineTo(cx - 11, cy + 9);
        ctx.closePath();
        ctx.moveTo(cx, cy - 3);
        ctx.lineTo(cx, cy + 2);
        ctx.moveTo(cx, cy + 5.5);
        ctx.lineTo(cx, cy + 5.6);
    }

    ctx.stroke();
    ctx.restore();
}

/** Meniru tracking-[0.06em] label KPI dengan hair space antar huruf. */
function spaced(text: string): string {
    return text.split('').join(' ');
}

function fit(ctx: CanvasRenderingContext2D, text: string, max: number): string {
    if (ctx.measureText(text).width <= max) {
        return text;
    }

    let t = text;

    while (t.length > 1 && ctx.measureText(`${t}…`).width > max) {
        t = t.slice(0, -1);
    }

    return `${t}…`;
}
