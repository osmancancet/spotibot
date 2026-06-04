/**
 * TaskQueue - Asenkron işlem yönetimi
 * Bir işlem bitmeden diğeri başlamaz
 */

export type Task = () => Promise<void>;

class TaskQueue {
    private queue: Array<{
        task: Task;
        resolve: () => void;
        reject: (error: any) => void;
    }> = [];
    private isProcessing = false;

    /**
     * Kuyruğa yeni bir görev ekle
     */
    async enqueue(task: Task): Promise<void> {
        return new Promise((resolve, reject) => {
            this.queue.push({ task, resolve, reject });
            this.processNext();
        });
    }

    /**
     * Sıradaki görevi işle
     */
    private async processNext(): Promise<void> {
        if (this.isProcessing || this.queue.length === 0) {
            return;
        }

        this.isProcessing = true;
        const item = this.queue.shift();

        if (item) {
            try {
                await item.task();
                item.resolve();
            } catch (error) {
                item.reject(error);
            } finally {
                this.isProcessing = false;
                // Bir sonraki görevi işle
                this.processNext();
            }
        } else {
            this.isProcessing = false;
        }
    }

    /**
     * Kuyruğu temizle — bekleyen tüm task'lar iptal edilir
     */
    clear(): void {
        // Bekleyen task'ları reject et
        for (const item of this.queue) {
            item.reject(new Error('BOT_STOPPED'));
        }
        this.queue = [];
        // Not: şu an çalışan task'ı durduramayız, ama yeni task kabul etmeyiz
    }

    /**
     * Kuyruk durumunu kontrol et
     */
    getStatus(): { queueLength: number; isProcessing: boolean } {
        return {
            queueLength: this.queue.length,
            isProcessing: this.isProcessing,
        };
    }
}

export const taskQueue = new TaskQueue();
