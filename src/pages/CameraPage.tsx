import React, { useState, useEffect, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { Camera, Image as ImageIcon, AlertCircle, X, Trash2, ArrowLeft, Upload } from 'lucide-react';
import { saveCameraPhoto, getUndevelopedPhotosCount, getAllCameraPhotos, deleteCameraPhoto, markCameraPhotoDeveloped, type CameraPhoto } from '@/utils/adminStorage';
import { useAdventure } from '@/contexts/AdventureContext';
import StopsNotReady from '@/components/StopsNotReady';
import { checkpointKey } from '@/utils/memoryBookGenerator';
import { uploadPhotoToStorage } from '@/utils/photoUpload';
import { syncCheckpointPhoto } from '@/utils/supabaseSync';
import type { Photo } from '@/components/TimelineSection';
import { toast } from 'sonner';
import { openCamera, requestBackCamera } from '@/utils/cameraSession';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { isVideoFrameReady, isBlankCapture } from '@/utils/cameraCapture';
import { useDialogLayer } from '@/hooks/useDialogLayer';

const CameraPage = () => {
  const { itineraryState, stopsStatus, upsertPhoto, user, queuePhotoUpload, flushOffline } = useAdventure();
  const [undevelopedCount, setUndevelopedCount] = useState(0);
  const [isCapturing, setIsCapturing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasSnapped, setHasSnapped] = useState(false);
  /** Set once the video has a frame to draw. The shutter waits for it. */
  const [cameraReady, setCameraReady] = useState(false);
  const [showGallery, setShowGallery] = useState(false);
  const [photos, setPhotos] = useState<CameraPhoto[]>([]);
  const [selectedPhoto, setSelectedPhoto] = useState<CameraPhoto | null>(null);
  /** Photo waiting on "Delete this photo?". Deleting a roll photo can't be undone. */
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [showPromoteModal, setShowPromoteModal] = useState(false);
  const [selectedCheckpoint, setSelectedCheckpoint] = useState<string>('');
  const videoRef = useRef<HTMLVideoElement>(null);

  const closePhoto = () => setSelectedPhoto(null);
  const photoPanelRef = useDialogLayer(selectedPhoto !== null, closePhoto);
  const closePromote = () => { setShowPromoteModal(false); setSelectedCheckpoint(''); };
  const promotePanelRef = useDialogLayer(showPromoteModal, closePromote);

  useEffect(() => {
    fetchCount();
    
    // Turns off when you leave this screen, even if the camera was still
    // starting up (see utils/cameraSession.ts).
    const camera = openCamera(
      requestBackCamera,
      (stream) => {
        if (videoRef.current) videoRef.current.srcObject = stream;
      },
      (err) => {
        console.error("Error accessing camera:", err);
        setError("Camera permission denied or unavailable");
      },
    );

    return () => {
      camera.stop();
    };
  }, []);

  const fetchCount = async () => {
    const count = await getUndevelopedPhotosCount();
    setUndevelopedCount(count);
  };

  const openGallery = async () => {
    const all = await getAllCameraPhotos();
    setPhotos(all);
    setShowGallery(true);
  };

  const handleDeletePhoto = async (photoId: string) => {
    await deleteCameraPhoto(photoId);
    setPhotos((prev) => prev.filter((p) => p.id !== photoId));
    setSelectedPhoto(null);
    fetchCount();
  };

  const toggleSelected = (photoId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(photoId)) {
        next.delete(photoId);
      } else {
        next.add(photoId);
      }
      return next;
    });
  };

  const handlePromote = async () => {
    if (!selectedCheckpoint || selectedIds.size === 0) {
      toast.error("Select checkpoint and photos");
      return;
    }

    try {
      const toPromote = photos.filter((p) => selectedIds.has(p.id));
      for (const photo of toPromote) {
        // Signed in, the frame has to reach Storage: the Memory Book clears the local
        // photo store and refills it from the cloud on every load, so a local-only
        // promote is wiped before it can ever render on a page.
        const storageUrl = user
          ? (await uploadPhotoToStorage(photo.dataUrl, selectedCheckpoint, photo.id)) ?? undefined
          : undefined;

        // Developed on purpose: the stop was already picked here, so there is nothing
        // left for the Develop Film panel to ask.
        const filed: Photo = {
          id: photo.id,
          checkpointId: selectedCheckpoint,
          src: photo.dataUrl,
          storageUrl,
          timestamp: photo.timestamp,
          isDeveloped: true,
          // Uploaded but no cloud row yet: a cloud reload keeps it and retries the row.
          cloudSynced: storageUrl ? false : undefined,
        };

        await upsertPhoto(filed);
        if (user && storageUrl) {
          if (await syncCheckpointPhoto(filed)) {
            await upsertPhoto({ ...filed, cloudSynced: true });
          }
        } else if (user) {
          // Weak signal: upload once the connection is back.
          queuePhotoUpload(filed, selectedCheckpoint);
          void flushOffline();
        }
        await markCameraPhotoDeveloped(photo.id);
      }
      toast.success(`Promoted ${toPromote.length} photo(s) to Memory Book`);
      setShowPromoteModal(false);
      setSelectedIds(new Set());
      setSelectedCheckpoint('');
      setPhotos(await getAllCameraPhotos());
      fetchCount();
    } catch (err) {
      console.error("Error promoting photos:", err);
      toast.error("Failed to promote photos");
    }
  };

  const handleCapture = async () => {
    if (!videoRef.current || error) return;
    // Too early: the camera has no frame yet, and the capture would be blank.
    if (!isVideoFrameReady(videoRef.current)) {
      toast.error("Camera is still starting, try again in a moment");
      return;
    }

    setIsCapturing(true);
    setHasSnapped(true);
    
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      navigator.vibrate([50]);
    }

    setTimeout(() => {
      setHasSnapped(false);
    }, 300);

    try {
      const video = videoRef.current;
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      
      const context = canvas.getContext('2d');
      if (context) {
        context.drawImage(video, 0, 0);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
        if (isBlankCapture(dataUrl)) {
          toast.error("That photo came out empty, try again");
          return;
        }
        
        await saveCameraPhoto(dataUrl);
        toast.success("Photo captured!");
        fetchCount();
      }
    } catch (err) {
      console.error("Error capturing photo:", err);
      toast.error("Failed to capture photo");
    } finally {
      setIsCapturing(false);
    }
  };

  return (
    <div className="flex flex-col h-[calc(100dvh-64px)] md:h-[calc(100dvh-80px)] bg-black text-white px-4 pb-4 pt-20 md:pt-24">
      <div className="flex justify-between items-center mb-8 mt-4">
        <h1 className="text-2xl font-bold">Disposable Camera</h1>
        <button
          onClick={openGallery}
          className="flex min-h-[44px] items-center gap-2 bg-zinc-800 px-4 py-1.5 rounded-full hover:bg-zinc-700 transition-colors"
        >
          <ImageIcon className="w-4 h-4" />
          <span className="font-medium">{undevelopedCount}</span>
        </button>
      </div>
      
      <div className="flex-1 flex items-center justify-center relative">
        {/* Minimal viewfinder */}
        <div className="w-full max-w-sm aspect-[3/4] border-2 border-zinc-700 rounded-xl flex items-center justify-center relative overflow-hidden">
          {error ? (
            <div className="absolute inset-0 bg-zinc-900/50 flex flex-col items-center justify-center p-4 text-center">
              <AlertCircle className="w-8 h-8 text-red-500 mb-2" />
              <p className="text-sm text-zinc-400">{error}</p>
            </div>
          ) : (
            <>
              <video 
                ref={videoRef} 
                autoPlay 
                playsInline 
                onLoadedData={() => setCameraReady(true)}
                className="w-full h-full object-cover" 
              />
              <div 
                className="absolute inset-0 bg-white z-20 transition-opacity duration-300" 
                style={{ opacity: hasSnapped ? 1 : 0, pointerEvents: 'none' }} 
              />
            </>
          )}
          
          <div className="w-16 h-16 border-2 border-white/20 rounded-full flex items-center justify-center z-10 absolute pointer-events-none">
            <Camera className="w-8 h-8 text-white/50" />
          </div>
          {/* Viewfinder corners */}
          <div className="absolute top-8 left-8 w-6 h-6 border-t-2 border-l-2 border-white/30 pointer-events-none"></div>
          <div className="absolute top-8 right-8 w-6 h-6 border-t-2 border-r-2 border-white/30 pointer-events-none"></div>
          <div className="absolute bottom-8 left-8 w-6 h-6 border-b-2 border-l-2 border-white/30 pointer-events-none"></div>
          <div className="absolute bottom-8 right-8 w-6 h-6 border-b-2 border-r-2 border-white/30 pointer-events-none"></div>
        </div>
      </div>

      <div className="mt-6 mb-4 flex justify-center">
        <div className="relative">
          <Button
            size="lg"
            className="w-20 h-20 rounded-full bg-yellow-500 hover:bg-yellow-400 text-black shadow-[0_0_20px_rgba(234,179,8,0.3)] transition-transform active:scale-95 flex items-center justify-center"
            disabled={isCapturing || !!error || !cameraReady}
            onClick={handleCapture}
          >
            <Camera className="w-8 h-8" />
          </Button>
        </div>
      </div>

      {showGallery && (
        <div className="fixed inset-0 top-16 md:top-20 z-40 bg-black flex flex-col p-4">
          <div className="flex items-center gap-3 mb-6 mt-2">
            <button onClick={() => { setShowGallery(false); setSelectedIds(new Set()); }} className="flex items-center gap-2 px-3 py-2 bg-zinc-800/80 text-white rounded-lg text-sm hover:bg-zinc-700 flex-shrink-0">
              <ArrowLeft className="w-4 h-4" />
              Back
            </button>
            <h2 className="text-lg font-bold flex-1">Camera Roll</h2>
            <button onClick={() => { setShowGallery(false); setSelectedIds(new Set()); }} className="p-2 text-white/70 hover:text-white flex-shrink-0">
              <X className="w-5 h-5" />
            </button>
          </div>
          {photos.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-zinc-500 gap-2">
              <ImageIcon className="w-8 h-8" />
              <p className="text-sm">No photos yet</p>
            </div>
          ) : (
            <>
              <div className="flex-1 overflow-y-auto grid grid-cols-2 sm:grid-cols-3 gap-3 pb-8">
                {photos.map((photo) => (
                  <div key={photo.id} className="relative aspect-[3/4] rounded-lg overflow-hidden border border-zinc-700 cursor-pointer" onClick={() => setSelectedPhoto(photo)}>
                    <img src={photo.dataUrl} alt="Captured" className="w-full h-full object-cover" />
                    <input
                      type="checkbox"
                      checked={selectedIds.has(photo.id)}
                      onChange={() => toggleSelected(photo.id)}
                      onClick={(e) => e.stopPropagation()}
                      className="absolute top-2 left-2 w-4 h-4 cursor-pointer"
                    />
                    {selectedIds.has(photo.id) && (
                      <div className="absolute inset-0 bg-blue-500/30 pointer-events-none" />
                    )}
                  </div>
                ))}
              </div>
              {selectedIds.size > 0 && (
                <button
                  onClick={() => setShowPromoteModal(true)}
                  className="flex items-center justify-center gap-2 px-4 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-medium"
                >
                  <Upload className="w-4 h-4" />
                  Promote {selectedIds.size} to Memory Book
                </button>
              )}
            </>
          )}
        </div>
      )}

      {showPromoteModal && (
        <div className="fixed inset-0 z-50 bg-black/90 flex flex-col items-center justify-center p-4">
          <div
            ref={promotePanelRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="promote-title"
            tabIndex={-1}
            className="bg-zinc-900 rounded-lg p-6 max-w-sm w-full border border-zinc-700 outline-none"
          >
            <h3 id="promote-title" className="text-lg font-bold mb-4">Choose Checkpoint</h3>
            <div className="max-h-60 overflow-y-auto mb-6 space-y-2">
              {stopsStatus !== 'ready' && <StopsNotReady className="py-6" />}
              {itineraryState.map((item) => (
                <button
                  key={item.title}
                  onClick={() => setSelectedCheckpoint(checkpointKey(item))}
                  className={`w-full text-left px-4 py-3 rounded-lg transition-colors ${
                    selectedCheckpoint === checkpointKey(item)
                      ? "bg-blue-600 text-white"
                      : "bg-zinc-800 text-zinc-300 hover:bg-zinc-700"
                  }`}
                >
                  <div className="font-medium">{item.time}</div>
                  <div className="text-sm opacity-75">{item.title}</div>
                </button>
              ))}
            </div>
            <div className="flex gap-3">
              <button
                onClick={closePromote}
                className="flex-1 px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-white rounded-lg text-sm"
              >
                Cancel
              </button>
              <button
                onClick={handlePromote}
                disabled={!selectedCheckpoint}
                className="flex-1 px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:bg-zinc-700 text-white rounded-lg text-sm font-medium"
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}

      {selectedPhoto && (
        <div
          ref={photoPanelRef}
          role="dialog"
          aria-modal="true"
          aria-label="Photo from your camera roll"
          tabIndex={-1}
          className="fixed inset-0 z-50 bg-black/90 flex flex-col items-center justify-center p-4 outline-none"
          onClick={closePhoto}
        >
          <div className="absolute top-4 left-4">
            <button
              onClick={(e) => { e.stopPropagation(); closePhoto(); }}
              className="flex items-center gap-2 px-3 py-2 bg-zinc-800/80 text-white rounded-lg text-sm"
            >
              <ArrowLeft className="w-4 h-4" />
              Back
            </button>
          </div>
          <div className="absolute top-4 right-4 flex items-center gap-2">
            <button
              onClick={(e) => { e.stopPropagation(); setPendingDeleteId(selectedPhoto.id); }}
              className="flex min-h-[44px] items-center gap-2 px-3 py-2 bg-red-500/20 text-red-400 rounded-lg text-sm"
            >
              <Trash2 className="w-4 h-4" />
              Delete
            </button>
            {/* Closes the photo and goes back to the roll. It used to leave the
                camera page for home. */}
            <button
              onClick={(e) => { e.stopPropagation(); closePhoto(); }}
              aria-label="Close photo"
              className="grid h-11 w-11 place-items-center text-white/70 hover:text-white"
            >
              <X className="w-6 h-6" />
            </button>
          </div>
          <img
            src={selectedPhoto.dataUrl}
            alt="Captured"
            className="max-w-full max-h-[80vh] object-contain rounded-xl"
            onClick={(e) => e.stopPropagation()}
          />
          <p className="text-zinc-400 text-sm mt-4 flex items-center gap-2">
            <Camera className="w-4 h-4" />
            {new Date(selectedPhoto.timestamp).toLocaleString()}
          </p>
        </div>
      )}

      {/* Rendered here, not inside the viewer: React events bubble out of a
          portal to its parent, and the viewer closes on any click. */}
      <AlertDialog
        open={pendingDeleteId !== null}
        onOpenChange={(open) => { if (!open) setPendingDeleteId(null); }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this photo?</AlertDialogTitle>
            <AlertDialogDescription>
              It will be removed from your camera roll. This can't be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                const id = pendingDeleteId;
                setPendingDeleteId(null);
                if (id) void handleDeletePhoto(id);
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default CameraPage;
