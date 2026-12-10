import { Check, ClipboardCopy, Download, ExternalLink, Image } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import {
    copyImageToClipboard,
    copyText,
    downloadBlob,
} from '@/lib/p2h-summary-image';

export type ShareImagePayload = {
    blob: Blob;
    filename: string;
    caption: string;
};

/**
 * Dialog cadangan untuk laptop/desktop, saat menu bagikan perangkat tidak
 * tersedia: salin gambar, salin caption, lalu buka WhatsApp Web.
 */
export function ShareImageDialog({
    payload,
    onClose,
}: {
    payload: ShareImagePayload | null;
    onClose: () => void;
}) {
    const [imgCopied, setImgCopied] = useState(false);
    const [capCopied, setCapCopied] = useState(false);
    const captionRef = useRef<HTMLTextAreaElement>(null);

    const url = useMemo(
        () => (payload ? URL.createObjectURL(payload.blob) : null),
        [payload],
    );

    useEffect(
        () => () => {
            if (url) {
                URL.revokeObjectURL(url);
            }
        },
        [url],
    );

    const close = () => {
        setImgCopied(false);
        setCapCopied(false);
        onClose();
    };

    const canCopyImage =
        typeof window !== 'undefined' &&
        window.isSecureContext &&
        typeof ClipboardItem !== 'undefined';

    const copyImage = async () => {
        if (!payload) {
            return;
        }

        if (await copyImageToClipboard(payload.blob)) {
            setImgCopied(true);
            toast.success('Gambar disalin', {
                description: 'Tempel (Ctrl+V) di chat WhatsApp.',
            });
        } else {
            downloadBlob(payload.blob, payload.filename);
            toast.info('Browser tidak mengizinkan salin gambar', {
                description: 'Gambar diunduh, lampirkan manual di WhatsApp.',
            });
        }
    };

    const copyCaption = async () => {
        if (!payload) {
            return;
        }

        if (await copyText(payload.caption)) {
            setCapCopied(true);
            toast.success('Caption disalin');
        } else {
            captionRef.current?.focus();
            captionRef.current?.select();
            toast.info('Tekan Ctrl+C untuk menyalin caption');
        }
    };

    const openWhatsApp = () => {
        if (!payload) {
            return;
        }

        window.open(
            `https://web.whatsapp.com/send?text=${encodeURIComponent(payload.caption)}`,
            '_blank',
            'noopener,noreferrer',
        );
    };

    return (
        <Dialog open={payload !== null} onOpenChange={(o) => !o && close()}>
            <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
                <DialogHeader>
                    <DialogTitle>Kirim ke WhatsApp</DialogTitle>
                    <DialogDescription>
                        Salin gambar lalu tempel (Ctrl+V) di chat grup. Tombol
                        WhatsApp Web membuka chat dengan caption sudah terisi.
                    </DialogDescription>
                </DialogHeader>

                {url && (
                    <img
                        src={url}
                        alt="Pratinjau ringkasan"
                        className="max-h-72 w-full rounded-lg border object-contain"
                    />
                )}

                <div className="flex flex-wrap gap-2">
                    {canCopyImage ? (
                        <Button onClick={copyImage}>
                            {imgCopied ? <Check /> : <Image />}
                            {imgCopied ? 'Gambar disalin' : 'Salin gambar'}
                        </Button>
                    ) : null}
                    <Button
                        variant={canCopyImage ? 'outline' : 'default'}
                        onClick={() =>
                            payload &&
                            downloadBlob(payload.blob, payload.filename)
                        }
                    >
                        <Download />
                        Unduh gambar
                    </Button>
                </div>

                <div className="flex flex-col gap-2">
                    <Textarea
                        ref={captionRef}
                        readOnly
                        value={payload?.caption ?? ''}
                        rows={6}
                        className="font-mono text-xs"
                        onFocus={(e) => e.currentTarget.select()}
                    />
                    <div className="flex flex-wrap gap-2">
                        <Button variant="outline" onClick={copyCaption}>
                            {capCopied ? <Check /> : <ClipboardCopy />}
                            {capCopied ? 'Caption disalin' : 'Salin caption'}
                        </Button>
                        <Button variant="outline" onClick={openWhatsApp}>
                            <ExternalLink />
                            Buka WhatsApp Web
                        </Button>
                    </div>
                </div>

                {!canCopyImage && (
                    <p className="text-muted-foreground text-xs">
                        Salin gambar langsung hanya tersedia bila PIMS dibuka
                        lewat HTTPS. Untuk sekarang, unduh gambar lalu lampirkan
                        di WhatsApp.
                    </p>
                )}
            </DialogContent>
        </Dialog>
    );
}
