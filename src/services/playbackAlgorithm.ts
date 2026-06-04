/**
 * Playback Algorithm — Production Build
 *
 * Pattern: warmup(1-2s) → filler1(~31s) → hedef(%100) → döngü sonu
 *
 * Spotify kuralı: 30s+ oynatma = 1 dinlenme sayılır
 * Strateji:
 *   - Filler şarkılar kısa (~1:30-2:30) popüler track'ler
 *   - Kısa şarkılar + %13-17 → 31s minimum floor devreye girer
 *   - Efektif dinleme: ~%26 (31s/120s) → uzun şarkı %13'ten daha organik görünür
 *   - Hedef şarkı daima %100 dinlenir → her döngü = 1 gerçek dinlenme
 *   - Döngü süresi minimize edilir → saat başı maksimum hedef dinlenme
 *   - %30 ihtimalle tek filler → daha da hızlı döngü
 */

import { TEST_MODE } from '../config';
import { errorHandler } from './errorHandler';
import { humanLikeDelay } from '../utils/antiDetection';

export interface PlaybackCycle {
    warmup: boolean;
    fillerSong1: { url: string; listenPercentage: number };
    fillerSong2: { url: string; listenPercentage: number };
    targetSong: { url: string; listenPercentage: number };
    reversedOrder?: boolean;
    singleFiller?: boolean;
}

export interface PlaybackConfig {
    targetSongUrl: string;
    fillerSongs: string[];
    warmupDuration: number;
}

class PlaybackAlgorithm {
    private cycleCount = 0;
    private _fillerDurations: Record<string, number> = {};

    createCycle(config: PlaybackConfig): PlaybackCycle {
        this.cycleCount++;

        // En kısa popüler şarkılar (~1:30-2:21) — milyarlarca stream, kaldırılma riski yok
        const DEFAULT_FILLERS = [
            'https://open.spotify.com/track/3GVkPk8mqxz0itaAriG1L7', // Everybody Dies In Their Nightmares - XXXTENTACION 1:35
            'https://open.spotify.com/track/4PpEX4hPCxx9rVKjyCzaQq', // Hope - XXXTENTACION 1:50
            'https://open.spotify.com/track/2YpeDb67231RjR0MgVLzsG', // Old Town Road (Remix) - Lil Nas X 1:53
            'https://open.spotify.com/track/7m9OqQk4RVRkw9JJdeAw96', // Jocelyn Flores - XXXTENTACION 1:59
            'https://open.spotify.com/track/5TXDeTFVRVY7Cvt0Dw4vWW', // Revenge - XXXTENTACION 2:00
            'https://open.spotify.com/track/7AFASza1mXqntmGtbxXprO', // changes - XXXTENTACION 2:01
            'https://open.spotify.com/track/1hebznfOneYJsTxkwN59Wy', // the remedy for a broken heart - XXXTENTACION 2:00
            'https://open.spotify.com/track/0JP9xo3adEtGSdUEISiszL', // Moonlight - XXXTENTACION 2:15
            'https://open.spotify.com/track/3tjFYV6RSFtuktYl3ZtYcq', // Mood - 24kGoldn ft. iann dior 2:20
            'https://open.spotify.com/track/5HCyWlXZPP0y6Gqq8TgA20', // STAY - The Kid LAROI & Justin Bieber 2:21
        ];

        // Hardcoded süreler (ms) — Spotify EME ile JS'den süre çekilemiyor
        const FILLER_DURATIONS: Record<string, number> = {
            '3GVkPk8mqxz0itaAriG1L7': 95000,   // 1:35
            '4PpEX4hPCxx9rVKjyCzaQq': 110000,  // 1:50
            '2YpeDb67231RjR0MgVLzsG': 113000,  // 1:53
            '7m9OqQk4RVRkw9JJdeAw96': 119000,  // 1:59
            '5TXDeTFVRVY7Cvt0Dw4vWW': 120000,  // 2:00
            '7AFASza1mXqntmGtbxXprO': 121000,  // 2:01
            '1hebznfOneYJsTxkwN59Wy': 120000,  // 2:00
            '0JP9xo3adEtGSdUEISiszL': 135000,  // 2:15
            '3tjFYV6RSFtuktYl3ZtYcq': 140000,  // 2:20
            '5HCyWlXZPP0y6Gqq8TgA20': 141000,  // 2:21
        };

        // Duration lookup — kısa şarkılar için hardcoded, bilinmeyenler için 45s fallback
        this._fillerDurations = FILLER_DURATIONS;

        const fillers = config.fillerSongs && config.fillerSongs.length > 0
            ? config.fillerSongs
            : DEFAULT_FILLERS;

        // Fisher-Yates shuffle — daha doğru rastgeleleştirme
        const shuffled = [...fillers];
        for (let i = shuffled.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
        }
        const f1 = shuffled[0] || fillers[0];
        const f2 = shuffled[1] || fillers[1] || fillers[0];

        // Filler1: %13-17 (~30-35s dinleme)
        const filler1Pct = 13 + Math.random() * 4;
        // Filler2: %13-17
        const filler2Pct = 13 + Math.random() * 4;
        // %25 ihtimalle sıra ters
        const reversedOrder = Math.random() < 0.25;
        // %30 ihtimalle tek filler (daha da hızlı döngü)
        const singleFiller = Math.random() < 0.30;

        const modeLabel = singleFiller ? '⚡tek' : (reversedOrder ? '↩ters' : '→');

        errorHandler.log(
            `🔄 #${this.cycleCount}` +
            ` …${config.targetSongUrl.split('/').pop()?.substring(0, 8) || '?'}` +
            ` F1:${Math.round(filler1Pct)}% F2:${Math.round(filler2Pct)}%` +
            ` ${modeLabel}`
        );

        return {
            warmup: true,
            fillerSong1: { url: f1, listenPercentage: filler1Pct },
            fillerSong2: { url: f2, listenPercentage: filler2Pct },
            targetSong: { url: config.targetSongUrl, listenPercentage: 55 + Math.random() * 10 },
            reversedOrder,
            singleFiller,
        };
    }

    async executeCycle(
        cycle: PlaybackCycle,
        onStep: (step: string) => Promise<void>,
    ): Promise<void> {
        // 1. Isınma — kısa (prodüksiyon hızı)
        await onStep('warmup');
        if (TEST_MODE) {
            await humanLikeDelay(200, 400);
        } else {
            await humanLikeDelay(400, 800);
        }

        if (cycle.singleFiller) {
            // Tek filler modu — filler1 → direkt hedef
            await onStep('fillerSong1');
            await onStep('skipFiller1');
        } else {
            // Normal: 2 filler
            const steps = cycle.reversedOrder
                ? [
                    { step: 'fillerSong2', url: cycle.fillerSong2.url, pct: cycle.fillerSong2.listenPercentage },
                    { step: 'fillerSong1', url: cycle.fillerSong1.url, pct: cycle.fillerSong1.listenPercentage },
                ]
                : [
                    { step: 'fillerSong1', url: cycle.fillerSong1.url, pct: cycle.fillerSong1.listenPercentage },
                    { step: 'fillerSong2', url: cycle.fillerSong2.url, pct: cycle.fillerSong2.listenPercentage },
                ];

            await onStep(steps[0].step);
            await onStep('skipFiller1');
            await onStep(steps[1].step);
        }

        // Hedef şarkı — TAM DİNLE (%100)
        await onStep('targetSong');

        // Döngü sonu
        await onStep('cycleEnd');
    }

    /**
     * Track URL'den bilinen süreyi döndür (ms). Bilinmiyorsa 0.
     */
    getKnownDuration(trackUrl: string): number {
        const id = trackUrl.split('/').pop()?.split('?')[0] || '';
        return this._fillerDurations[id] || 0;
    }

    getCycleCount(): number {
        return this.cycleCount;
    }

    reset(): void {
        this.cycleCount = 0;
    }
}

export const playbackAlgorithm = new PlaybackAlgorithm();
