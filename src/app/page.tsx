'use client';

import { useState, useCallback, useRef } from 'react';
import { FFmpeg } from '@ffmpeg/ffmpeg';
import { fetchFile, toBlobURL } from '@ffmpeg/util';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import {
  Upload,
  Play,
  Download,
  Film,
  Loader2,
  CheckCircle2,
  AlertCircle,
  X,
  FileVideo,
} from 'lucide-react';

const SUPPORTED_EXTENSIONS = ['.mp4', '.mov', '.mkv', '.avi', '.webm', '.m4v'];
const FPS_OPTIONS = [
  { value: '60', scale: 2, label: '60 FPS', desc: 'Scale ×2' },
  { value: '120', scale: 6, label: '120 FPS', desc: 'Scale ×6' },
  { value: '240', scale: 12, label: '240 FPS', desc: 'Scale ×12' },
] as const;

type Status = 'idle' | 'loading-ffmpeg' | 'ready' | 'processing' | 'done' | 'error';

export default function Home() {
  const [ffmpegLoaded, setFfmpegLoaded] = useState(false);
  const [ffmpegLoading, setFfmpegLoading] = useState(false);
  const [status, setStatus] = useState<Status>('idle');
  const [selectedFps, setSelectedFps] = useState<string>('');
  const [file, setFile] = useState<File | null>(null);
  const [progress, setProgress] = useState(0);
  const [errorMessage, setErrorMessage] = useState('');
  const [outputUrl, setOutputUrl] = useState<string>('');
  const [isDragging, setIsDragging] = useState(false);
  const [ffmpegLoadProgress, setFfmpegLoadProgress] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const ffmpegRef = useRef<FFmpeg | null>(null);

  const loadFFmpeg = useCallback(async () => {
    if (ffmpegLoaded || ffmpegLoading) return;
    setFfmpegLoading(true);
    setFfmpegLoadProgress('Loading FFmpeg core...');

    try {
      const ffmpeg = new FFmpeg();
      ffmpegRef.current = ffmpeg;

      const baseURL = 'https://unpkg.com/@ffmpeg/core@0.12.10/dist/esm';

      await ffmpeg.load({
        coreURL: await toBlobURL(`${baseURL}/ffmpeg-core.js`, 'text/javascript'),
        wasmURL: await toBlobURL(`${baseURL}/ffmpeg-core.wasm`, 'application/wasm'),
        workerURL: await toBlobURL(`${baseURL}/ffmpeg-core.worker.js`, 'text/javascript'),
      });

      ffmpeg.on('progress', ({ progress: p }) => {
        setProgress(Math.round(p * 100));
      });

      setFfmpegLoaded(true);
      setFfmpegLoadProgress('');
      setStatus('ready');
    } catch (err) {
      console.error('Failed to load FFmpeg:', err);
      setFfmpegLoadProgress('');
      setErrorMessage('Failed to load FFmpeg. Please ensure your browser supports SharedArrayBuffer (HTTPS required).');
      setStatus('error');
    }
    setFfmpegLoading(false);
  }, [ffmpegLoaded, ffmpegLoading]);

  const validateFile = (f: File): string | null => {
    const ext = '.' + f.name.split('.').pop()?.toLowerCase();
    if (!SUPPORTED_EXTENSIONS.includes(ext)) {
      return `Unsupported format: ${ext}. Supported: ${SUPPORTED_EXTENSIONS.join(', ')}`;
    }
    return null;
  };

  const handleFileSelect = useCallback((selectedFile: File) => {
    const error = validateFile(selectedFile);
    if (error) {
      setErrorMessage(error);
      setStatus('error');
      return;
    }
    setFile(selectedFile);
    setErrorMessage('');
    setOutputUrl('');
    if (ffmpegLoaded) setStatus('ready');
  }, [ffmpegLoaded]);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);

    const droppedFile = e.dataTransfer.files[0];
    if (droppedFile) {
      handleFileSelect(droppedFile);
    }
  }, [handleFileSelect]);

  const handleFileInput = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (selectedFile) {
      handleFileSelect(selectedFile);
    }
  }, [handleFileSelect]);

  const clearFile = useCallback(() => {
    setFile(null);
    setOutputUrl('');
    setSelectedFps('');
    setProgress(0);
    setErrorMessage('');
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (ffmpegLoaded) setStatus('ready');
  }, [ffmpegLoaded]);

  const processVideo = useCallback(async () => {
    if (!ffmpegRef.current || !file || !selectedFps) return;

    const ffmpeg = ffmpegRef.current;
    const fpsOption = FPS_OPTIONS.find((o) => o.value === selectedFps);
    if (!fpsOption) return;

    setStatus('processing');
    setProgress(0);
    setOutputUrl('');
    setErrorMessage('');

    try {
      const inputExt = file.name.split('.').pop()?.toLowerCase() || 'mp4';
      const inputFileName = `input.${inputExt}`;
      const outputFileName = `output.mp4`;

      await ffmpeg.writeFile(inputFileName, await fetchFile(file));

      const baseName = file.name.replace(/\.[^.]+$/, '').replace(/_output$/, '');
      await ffmpeg.exec([
        '-y',
        '-itsscale', String(fpsOption.scale),
        '-i', inputFileName,
        '-c:v', 'copy',
        '-c:a', 'copy',
        '-movflags', '+faststart',
        outputFileName,
      ]);

      const data = await ffmpeg.readFile(outputFileName);
      const blob = new Blob([data], { type: 'video/mp4' });
      const url = URL.createObjectURL(blob);
      setOutputUrl(url);

      await ffmpeg.deleteFile(inputFileName);
      await ffmpeg.deleteFile(outputFileName);

      setStatus('done');
    } catch (err) {
      console.error('Processing failed:', err);
      setErrorMessage('Processing failed. The video format may not be compatible with ffmpeg.wasm.');
      setStatus('error');
    }
  }, [file, selectedFps]);

  const handleDownload = useCallback(() => {
    if (!outputUrl || !file) return;
    const baseName = file.name.replace(/\.[^.]+$/, '').replace(/_output$/, '');
    const a = document.createElement('a');
    a.href = outputUrl;
    a.download = `${baseName}_output.mp4`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }, [outputUrl, file]);

  const formatFileSize = (bytes: number) => {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    if (bytes < 1024 * 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
    return (bytes / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
  };

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <main className="flex-1 flex items-center justify-center p-4 sm:p-8">
        <div className="w-full max-w-xl space-y-6">
          {/* Header */}
          <div className="text-center space-y-2">
            <div className="flex items-center justify-center gap-2">
              <Film className="h-8 w-8 text-primary" />
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
                paschafps Quality Method
              </h1>
            </div>
            <p className="text-muted-foreground text-sm sm:text-base">
              Apply ITS scale to your video using client-side FFmpeg — no upload to any server.
            </p>
          </div>

          {/* FFmpeg Load Status */}
          {!ffmpegLoaded && !ffmpegLoading && status !== 'error' && (
            <Card className="border-dashed">
              <CardContent className="pt-6">
                <div className="text-center space-y-3">
                  <p className="text-sm text-muted-foreground">
                    FFmpeg WASM needs to be loaded before processing. Click below to initialize.
                  </p>
                  <Button onClick={loadFFmpeg} className="gap-2">
                    <Loader2 className="h-4 w-4" />
                    Load FFmpeg Engine
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {ffmpegLoading && (
            <Card>
              <CardContent className="pt-6">
                <div className="flex items-center gap-3">
                  <Loader2 className="h-5 w-5 animate-spin text-primary" />
                  <p className="text-sm text-muted-foreground">{ffmpegLoadProgress}</p>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Error Message */}
          {status === 'error' && errorMessage && (
            <Card className="border-destructive/50 bg-destructive/5">
              <CardContent className="pt-6">
                <div className="flex items-start gap-3">
                  <AlertCircle className="h-5 w-5 text-destructive mt-0.5 shrink-0" />
                  <div className="space-y-2">
                    <p className="text-sm text-destructive font-medium">{errorMessage}</p>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setErrorMessage('');
                        setStatus(ffmpegLoaded ? 'ready' : 'idle');
                      }}
                    >
                      Dismiss
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Upload Area */}
          {ffmpegLoaded && (
            <>
              {/* Drop Zone */}
              {!file && (
                <Card
                  className={`border-2 border-dashed transition-colors cursor-pointer ${
                    isDragging
                      ? 'border-primary bg-primary/5'
                      : 'border-muted-foreground/25 hover:border-primary/50'
                  }`}
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <CardContent className="pt-8 pb-8">
                    <div className="text-center space-y-4">
                      <div className="mx-auto w-16 h-16 rounded-full bg-muted flex items-center justify-center">
                        <Upload className="h-8 w-8 text-muted-foreground" />
                      </div>
                      <div className="space-y-1">
                        <p className="font-medium">
                          Drag &amp; drop your video here
                        </p>
                        <p className="text-sm text-muted-foreground">
                          or click to browse
                        </p>
                      </div>
                      <div className="flex flex-wrap justify-center gap-1.5">
                        {SUPPORTED_EXTENSIONS.map((ext) => (
                          <Badge key={ext} variant="secondary" className="text-xs">
                            {ext}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  </CardContent>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept={SUPPORTED_EXTENSIONS.join(',')}
                    className="hidden"
                    onChange={handleFileInput}
                  />
                </Card>
              )}

              {/* File Selected */}
              {file && (
                <Card>
                  <CardHeader className="pb-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="shrink-0 w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center">
                          <FileVideo className="h-5 w-5 text-primary" />
                        </div>
                        <div className="min-w-0">
                          <CardTitle className="text-sm font-medium truncate">
                            {file.name}
                          </CardTitle>
                          <CardDescription className="text-xs">
                            {formatFileSize(file.size)}
                          </CardDescription>
                        </div>
                      </div>
                      {status !== 'processing' && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 shrink-0"
                          onClick={clearFile}
                        >
                          <X className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                  </CardHeader>
                </Card>
              )}

              {/* FPS Selection */}
              {file && (status === 'ready' || status === 'done') && (
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base">Select Video FPS</CardTitle>
                    <CardDescription>
                      Choose the frame rate of your source video
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="grid grid-cols-3 gap-3">
                      {FPS_OPTIONS.map((opt) => (
                        <button
                          key={opt.value}
                          onClick={() => setSelectedFps(opt.value)}
                          className={`relative flex flex-col items-center gap-1 rounded-lg border-2 p-4 transition-all ${
                            selectedFps === opt.value
                              ? 'border-primary bg-primary/5 text-primary'
                              : 'border-muted hover:border-primary/30'
                          }`}
                        >
                          <span className="text-lg font-bold">{opt.label}</span>
                          <span className="text-xs text-muted-foreground">{opt.desc}</span>
                          {selectedFps === opt.value && (
                            <CheckCircle2 className="absolute top-2 right-2 h-4 w-4 text-primary" />
                          )}
                        </button>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              )}

              {/* Process Button */}
              {file && status === 'ready' && selectedFps && (
                <Button
                  onClick={processVideo}
                  className="w-full gap-2 h-12 text-base"
                  size="lg"
                >
                  <Play className="h-5 w-5" />
                  Process Video
                </Button>
              )}

              {/* Processing Progress */}
              {status === 'processing' && (
                <Card>
                  <CardContent className="pt-6 space-y-4">
                    <div className="flex items-center gap-3">
                      <Loader2 className="h-5 w-5 animate-spin text-primary shrink-0" />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium">Processing video...</p>
                        <p className="text-xs text-muted-foreground">
                          ITS scale ×{FPS_OPTIONS.find((o) => o.value === selectedFps)?.scale} — stream copy + faststart, no re-encoding
                        </p>
                      </div>
                    </div>
                    <Progress value={progress} className="h-2" />
                    <p className="text-xs text-center text-muted-foreground">
                      {progress}%
                    </p>
                  </CardContent>
                </Card>
              )}

              {/* Done */}
              {status === 'done' && outputUrl && (
                <Card className="border-green-500/30 bg-green-500/5">
                  <CardContent className="pt-6 space-y-4">
                    <div className="flex items-center gap-3">
                      <CheckCircle2 className="h-5 w-5 text-green-500 shrink-0" />
                      <p className="text-sm font-medium text-green-700 dark:text-green-400">
                        Processing complete
                      </p>
                    </div>
                    <div className="flex gap-3">
                      <Button onClick={handleDownload} className="flex-1 gap-2">
                        <Download className="h-4 w-4" />
                        Download Result
                      </Button>
                      <Button
                        variant="outline"
                        onClick={() => {
                          clearFile();
                        }}
                        className="gap-2"
                      >
                        New File
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              )}
            </>
          )}
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t py-4 text-center">
        <p className="text-xs text-muted-foreground">
          paschafps Quality Method — All processing happens in your browser. No data is sent to any server.
        </p>
      </footer>
    </div>
  );
}