import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { useNavigate } from "react-router-dom";
import { X, Save, Sparkles, Lock } from "lucide-react";
import type { Photo, Sticker } from "@/components/TimelineSection";
import { applyFilter, type FilterPreset, getAllFilters, getFilterName } from "@/utils/pixelFilters";
import { applyFrame, type FramePreset, getAllFrames, getFrameName } from "@/utils/pixelFrames";
import { createCanvasFromImage, canvasToDataURL } from "@/utils/photoProcessing";
import { createLatestGate } from "@/utils/latestGate";
import { useDialogLayer } from "@/hooks/useDialogLayer";
import StickerPicker, { type StickerType, stickerComponents } from "./StickerPicker";
import { Slider } from "@/components/ui/slider";
import { useAdventure } from "@/contexts/AdventureContext";
import { isOwned, priceOf } from "@/utils/shop";
import { savePhotoThenClose } from "@/utils/photoSaveFlow";

interface PhotoEditorProps {
  photoSrc: string;
  checkpointId: string;
  /** Resolves once the photo is saved; rejects if it wasn't. The editor stays
   *  open (and says so) until it resolves. */
  onSave: (photo: Omit<Photo, "id" | "timestamp">) => Promise<void>;
  onClose: () => void;
}

/** Shop-gated filters. Implemented locally (canvas passes, same shape as
 *  `pixelFilters.ts`) rather than added to that shared module, since this
 *  gating work is scoped to the editor only. */
type ShopFilterId = "polaroid" | "disposable";
type EditorFilter = FilterPreset | ShopFilterId;

const SHOP_FILTERS: { id: ShopFilterId; skuId: string; label: string }[] = [
  { id: "polaroid", skuId: "filter.polaroid", label: "Polaroid" },
  { id: "disposable", skuId: "filter.disposable", label: "Disposable Cam" },
];

const isShopFilter = (filter: EditorFilter): filter is ShopFilterId =>
  filter === "polaroid" || filter === "disposable";

/** Classic disposable-camera date stamp, e.g. "08 08 '26". PhotoEditor is
 *  never given the photo's own capture timestamp (Photo.timestamp is only
 *  assigned later, in AdventureContext.addPhoto, once the photo is saved) —
 *  so this uses today's date at the moment of editing, the closest available
 *  proxy. */
const formatDisposableDate = (date: Date): string => {
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  const yy = String(date.getFullYear()).slice(-2);
  return `${mm} ${dd} '${yy}`;
};

/** White polaroid stock with a soft bloom over the photo window. Draws in
 *  place (same canvas dimensions) so stickers and the frame pass still line
 *  up, matching how `pixelFrames.ts` draws its borders. */
const applyPolaroidFilter = (canvas: HTMLCanvasElement): HTMLCanvasElement => {
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  const width = canvas.width;
  const height = canvas.height;

  const original = document.createElement("canvas");
  original.width = width;
  original.height = height;
  const originalCtx = original.getContext("2d");
  if (!originalCtx) return canvas;
  originalCtx.drawImage(canvas, 0, 0);

  const borderSide = Math.round(Math.min(width, height) * 0.06);
  const borderTop = borderSide;
  const borderBottom = Math.round(Math.min(width, height) * 0.16);
  const innerWidth = width - borderSide * 2;
  const innerHeight = height - borderTop - borderBottom;

  // Polaroid stock
  ctx.fillStyle = "#faf7f0";
  ctx.fillRect(0, 0, width, height);

  // Photo, scaled to cover the inner window
  const scale = Math.max(innerWidth / width, innerHeight / height);
  const drawW = width * scale;
  const drawH = height * scale;
  const dx = borderSide + (innerWidth - drawW) / 2;
  const dy = borderTop + (innerHeight - drawH) / 2;
  ctx.drawImage(original, dx, dy, drawW, drawH);

  // Soft bloom, clipped to the photo window only
  ctx.save();
  ctx.beginPath();
  ctx.rect(borderSide, borderTop, innerWidth, innerHeight);
  ctx.clip();
  const gradient = ctx.createRadialGradient(
    borderSide + innerWidth / 2,
    borderTop + innerHeight / 2,
    0,
    borderSide + innerWidth / 2,
    borderTop + innerHeight / 2,
    Math.max(innerWidth, innerHeight) * 0.7
  );
  gradient.addColorStop(0, "rgba(255, 255, 255, 0.3)");
  gradient.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.globalCompositeOperation = "screen";
  ctx.fillStyle = gradient;
  ctx.fillRect(borderSide, borderTop, innerWidth, innerHeight);
  ctx.globalCompositeOperation = "source-over";
  ctx.restore();

  return canvas;
};

/** Grain, a bright-center flash falloff, and an orange date stamp — a
 *  disposable camera. Draws in place, same as `applyPolaroidFilter`. */
const applyDisposableFilter = (canvas: HTMLCanvasElement, dateLabel: string): HTMLCanvasElement => {
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  const width = canvas.width;
  const height = canvas.height;

  // Grain
  const grainPass = ctx.getImageData(0, 0, width, height);
  const grainData = grainPass.data;
  for (let i = 0; i < grainData.length; i += 4) {
    const grain = (Math.random() - 0.5) * 35;
    grainData[i] = Math.min(255, Math.max(0, grainData[i] + grain));
    grainData[i + 1] = Math.min(255, Math.max(0, grainData[i + 1] + grain));
    grainData[i + 2] = Math.min(255, Math.max(0, grainData[i + 2] + grain));
  }
  ctx.putImageData(grainPass, 0, 0);

  // Flash falloff — bright center fading to darker edges
  const centerX = width / 2;
  const centerY = height / 2;
  const maxDist = Math.sqrt(centerX * centerX + centerY * centerY);
  const flashPass = ctx.getImageData(0, 0, width, height);
  const flashData = flashPass.data;
  for (let i = 0; i < flashData.length; i += 4) {
    const x = (i / 4) % width;
    const y = Math.floor(i / 4 / width);
    const dist = Math.sqrt((x - centerX) ** 2 + (y - centerY) ** 2) / maxDist;
    const falloff = 1 - dist * 0.6;
    flashData[i] = Math.min(255, flashData[i] * falloff * 1.15);
    flashData[i + 1] = Math.min(255, flashData[i + 1] * falloff * 1.1);
    flashData[i + 2] = Math.min(255, flashData[i + 2] * falloff * 1.02);
  }
  ctx.putImageData(flashPass, 0, 0);

  // Orange date stamp, bottom-right
  const fontSize = Math.max(14, Math.round(height * 0.035));
  ctx.font = `${fontSize}px monospace`;
  ctx.fillStyle = "rgba(255, 140, 40, 0.85)";
  ctx.textAlign = "right";
  ctx.textBaseline = "bottom";
  const pad = Math.round(height * 0.025);
  ctx.fillText(dateLabel, width - pad, height - pad);

  return canvas;
};

const PhotoEditor = ({ photoSrc, checkpointId, onSave, onClose }: PhotoEditorProps) => {
  const { profile } = useAdventure();
  const navigate = useNavigate();
  const reduceMotion = useReducedMotion();
  const purchases = profile?.purchases ?? [];
  const dateStampLabel = useMemo(() => formatDisposableDate(new Date()), []);

  const [selectedFilter, setSelectedFilter] = useState<EditorFilter>("none");
  const [filterIntensity, setFilterIntensity] = useState<number>(100);
  const [selectedFrame, setSelectedFrame] = useState<FramePreset>("none");
  const [stickers, setStickers] = useState<Sticker[]>([]);
  const [caption, setCaption] = useState("");
  const [showStickerPicker, setShowStickerPicker] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  /** True from Save until the save has finished; the editor can't close meanwhile. */
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  /** Escape is easy to hit by accident, so it only closes a photo nobody has worked on. */
  const edited = selectedFilter !== "none" || selectedFrame !== "none" || stickers.length > 0 || caption !== "";
  const panelRef = useDialogLayer(true, () => {
    if (showStickerPicker) setShowStickerPicker(false);
    else if (!isSaving && !edited) onClose();
  });
  /** Bumped after each drawn preview so the sticker overlay re-measures. It
   *  used to hold a JPEG of the preview, encoded on every change and never shown. */
  const [previewVersion, setPreviewVersion] = useState(0);
  /** Drops a slow preview render that finishes after a newer one started, so
   *  the canvas never steps back to an older filter or frame. */
  const previewGate = useRef(createLatestGate()).current;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const [selectedSticker, setSelectedSticker] = useState<Sticker | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isResizing, setIsResizing] = useState(false);
  const [isRotating, setIsRotating] = useState(false);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const [resizeStartDistance, setResizeStartDistance] = useState(0);
  const [resizeStartScale, setResizeStartScale] = useState(1);
  const [rotateStartAngle, setRotateStartAngle] = useState(0);
  const [rotateStartRotation, setRotateStartRotation] = useState(0);

  // Reset intensity to 100 when filter changes
  useEffect(() => {
    setFilterIntensity(100);
  }, [selectedFilter]);

  // Render preview when filter, frame, or intensity change. Stickers aren't
  // drawn on the canvas while editing (they live on the overlay), so moving one
  // doesn't re-run the filter pipeline. A short wait means dragging the
  // intensity slider renders once it settles, not on every step.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void renderPreview();
    }, 120);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedFilter, filterIntensity, selectedFrame, photoSrc]);

  // Update overlay when canvas size changes
  useEffect(() => {
    const updateOverlay = () => {
      if (!canvasRef.current || !overlayRef.current) return;
      
      // The overlay should match the canvas container size
      // Since canvas uses object-contain, we need to account for the actual displayed size
      const canvas = canvasRef.current;
      const container = canvas.parentElement;
      if (!container) return;
      
      // Get the actual displayed canvas dimensions
      const canvasRect = canvas.getBoundingClientRect();
      const containerRect = container.getBoundingClientRect();
      
      // Position overlay to match canvas display area
      overlayRef.current.style.width = `${canvasRect.width}px`;
      overlayRef.current.style.height = `${canvasRect.height}px`;
      overlayRef.current.style.left = `${canvasRect.left - containerRect.left}px`;
      overlayRef.current.style.top = `${canvasRect.top - containerRect.top}px`;
    };

    // Use ResizeObserver to watch canvas size changes
    const resizeObserver = new ResizeObserver(updateOverlay);
    if (canvasRef.current) {
      resizeObserver.observe(canvasRef.current);
    }

    updateOverlay();

    return () => {
      resizeObserver.disconnect();
    };
  }, [previewVersion]);

  const renderPreview = async () => {
    const token = previewGate.next();
    try {
      setIsProcessing(true);
      let canvas = await createCanvasFromImage(photoSrc);

      // Apply filter with intensity
      if (selectedFilter === "polaroid") {
        canvas = applyPolaroidFilter(canvas);
      } else if (selectedFilter === "disposable") {
        canvas = applyDisposableFilter(canvas, dateStampLabel);
      } else if (selectedFilter !== "none") {
        canvas = applyFilter(canvas, selectedFilter, filterIntensity);
      }

      // Apply frame
      if (selectedFrame !== "none") {
        canvas = applyFrame(canvas, selectedFrame);
      }

      // Don't draw stickers on canvas during editing - they're rendered on the overlay instead
      // Stickers will only be drawn on canvas when saving

      // A newer render started while this one ran: its result is out of date.
      if (!previewGate.isLatest(token)) return;

      if (canvasRef.current) {
        const displayCtx = canvasRef.current.getContext("2d");
        if (displayCtx) {
          canvasRef.current.width = canvas.width;
          canvasRef.current.height = canvas.height;
          displayCtx.drawImage(canvas, 0, 0);
        }
      }
      setPreviewVersion((v) => v + 1);
    } catch (error) {
      console.error("Error rendering preview:", error);
    } finally {
      if (previewGate.isLatest(token)) setIsProcessing(false);
    }
  };

  const drawSticker = (ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, sticker: Sticker) => {
    const size = Math.min(canvas.width, canvas.height) * 0.1 * sticker.scale;
    const x = (canvas.width * sticker.x) / 100;
    const y = (canvas.height * sticker.y) / 100;
    const rotation = sticker.rotation || 0;

    // Draw sticker as SVG (simplified - in production, use actual sticker rendering)
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate((rotation * Math.PI) / 180); // Convert degrees to radians
    ctx.scale(sticker.scale, sticker.scale);
    
    // Draw a simple shape for the sticker (you can enhance this)
    ctx.fillStyle = getStickerColor(sticker.type);
    ctx.beginPath();
    if (sticker.type.includes("heart")) {
      ctx.moveTo(0, size / 4);
      ctx.bezierCurveTo(0, 0, -size / 4, 0, -size / 4, size / 4);
      ctx.bezierCurveTo(-size / 4, size / 2, 0, size * 0.75, 0, size);
      ctx.bezierCurveTo(0, size * 0.75, size / 4, size / 2, size / 4, size / 4);
      ctx.bezierCurveTo(size / 4, 0, 0, 0, 0, size / 4);
      ctx.fill();
    } else if (sticker.type.includes("star")) {
      const spikes = 5;
      const outerRadius = size / 2;
      const innerRadius = size / 4;
      for (let i = 0; i < spikes * 2; i++) {
        const radius = i % 2 === 0 ? outerRadius : innerRadius;
        const angle = (i * Math.PI) / spikes;
        const x = Math.cos(angle) * radius;
        const y = Math.sin(angle) * radius;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fill();
    } else {
      // Default circle
      ctx.arc(0, 0, size / 4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  };

  const getStickerColor = (type: StickerType): string => {
    const colors: Record<StickerType, string> = {
      heart: "hsl(0, 70%, 60%)",
      "heart-filled": "hsl(0, 80%, 65%)",
      star: "hsl(45, 80%, 65%)",
      "star-filled": "hsl(45, 90%, 70%)",
      flower: "hsl(var(--primary))",
      "music-note": "hsl(var(--foreground))",
      coffee: "hsl(var(--primary))",
      camera: "hsl(var(--foreground))",
      sparkle: "hsl(45, 80%, 70%)",
    };
    return colors[type] || "hsl(var(--primary))";
  };

  const handleStickerSelect = (sticker: Sticker) => {
    setStickers([...stickers, sticker]);
    setSelectedSticker(sticker);
    setShowStickerPicker(false);
  };

  // Coordinate conversion utilities
  const pixelToPercent = useCallback((clientX: number, clientY: number) => {
    const overlayRect = overlayRef.current?.getBoundingClientRect();
    if (!overlayRect) return { x: 50, y: 50 };
    
    const x = ((clientX - overlayRect.left) / overlayRect.width) * 100;
    const y = ((clientY - overlayRect.top) / overlayRect.height) * 100;
    
    return {
      x: Math.max(0, Math.min(100, x)),
      y: Math.max(0, Math.min(100, y)),
    };
  }, []);

  const handleStickerClick = (sticker: Sticker, event: React.MouseEvent | React.TouchEvent) => {
    event.stopPropagation();
    setSelectedSticker(sticker);
  };

  const handleStickerMouseDown = (sticker: Sticker, event: React.MouseEvent) => {
    event.stopPropagation();
    setSelectedSticker(sticker);
    
    const overlayRect = overlayRef.current?.getBoundingClientRect();
    if (!overlayRect) return;
    
    const stickerX = (overlayRect.width * sticker.x) / 100;
    const stickerY = (overlayRect.height * sticker.y) / 100;
    
    setDragOffset({
      x: event.clientX - overlayRect.left - stickerX,
      y: event.clientY - overlayRect.top - stickerY,
    });
    
    setIsDragging(true);
  };

  const handleStickerTouchStart = (sticker: Sticker, event: React.TouchEvent) => {
    event.stopPropagation();
    setSelectedSticker(sticker);
    
    const overlayRect = overlayRef.current?.getBoundingClientRect();
    if (!overlayRect) return;
    
    const touch = event.touches[0];
    const stickerX = (overlayRect.width * sticker.x) / 100;
    const stickerY = (overlayRect.height * sticker.y) / 100;
    
    setDragOffset({
      x: touch.clientX - overlayRect.left - stickerX,
      y: touch.clientY - overlayRect.top - stickerY,
    });
    
    setIsDragging(true);
  };

  const handleResizeMouseDown = (sticker: Sticker, event: React.MouseEvent) => {
    event.stopPropagation();
    setSelectedSticker(sticker);
    setIsResizing(true);
    setResizeStartScale(sticker.scale);
    
    const overlayRect = overlayRef.current?.getBoundingClientRect();
    if (!overlayRect) return;
    
    // Calculate distance from sticker center to mouse position
    const stickerCenterX = (overlayRect.width * sticker.x) / 100 + overlayRect.left;
    const stickerCenterY = (overlayRect.height * sticker.y) / 100 + overlayRect.top;
    
    const baseSize = 48;
    const currentSize = baseSize * sticker.scale;
    const distance = Math.max(currentSize / 2, Math.sqrt(
      Math.pow(event.clientX - stickerCenterX, 2) + Math.pow(event.clientY - stickerCenterY, 2)
    ));
    setResizeStartDistance(distance);
  };

  const handleResizeTouchStart = (sticker: Sticker, event: React.TouchEvent) => {
    event.stopPropagation();
    setSelectedSticker(sticker);
    
    if (event.touches.length === 2) {
      // Pinch to zoom
      setIsResizing(true);
      setResizeStartScale(sticker.scale);
      
      const touch1 = event.touches[0];
      const touch2 = event.touches[1];
      const distance = Math.sqrt(
        Math.pow(touch2.clientX - touch1.clientX, 2) + Math.pow(touch2.clientY - touch1.clientY, 2)
      );
      setResizeStartDistance(distance);
    }
  };

  const handleRotateMouseDown = (sticker: Sticker, event: React.MouseEvent) => {
    event.stopPropagation();
    setSelectedSticker(sticker);
    setIsRotating(true);
    
    const overlayRect = overlayRef.current?.getBoundingClientRect();
    if (!overlayRect) return;
    
    const stickerCenterX = (overlayRect.width * sticker.x) / 100 + overlayRect.left;
    const stickerCenterY = (overlayRect.height * sticker.y) / 100 + overlayRect.top;
    
    const angle = Math.atan2(
      event.clientY - stickerCenterY,
      event.clientX - stickerCenterX
    ) * (180 / Math.PI);
    
    setRotateStartAngle(angle);
    setRotateStartRotation(sticker.rotation || 0);
  };

  const handleRotateTouchStart = (sticker: Sticker, event: React.TouchEvent) => {
    event.stopPropagation();
    setSelectedSticker(sticker);
    setIsRotating(true);
    
    const overlayRect = overlayRef.current?.getBoundingClientRect();
    if (!overlayRect) return;
    
    const touch = event.touches[0];
    const stickerCenterX = (overlayRect.width * sticker.x) / 100 + overlayRect.left;
    const stickerCenterY = (overlayRect.height * sticker.y) / 100 + overlayRect.top;
    
    const angle = Math.atan2(
      touch.clientY - stickerCenterY,
      touch.clientX - stickerCenterX
    ) * (180 / Math.PI);
    
    setRotateStartAngle(angle);
    setRotateStartRotation(sticker.rotation || 0);
  };

  // Global mouse/touch move handlers
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isDragging && !isResizing && !isRotating) return;
      if (!selectedSticker || !overlayRef.current) return;

      const overlayRect = overlayRef.current.getBoundingClientRect();
      
      if (isDragging) {
        const newPos = pixelToPercent(e.clientX - dragOffset.x, e.clientY - dragOffset.y);
        setStickers(
          stickers.map((s) =>
            s.id === selectedSticker.id ? { ...s, x: newPos.x, y: newPos.y } : s
          )
        );
      } else if (isResizing) {
        const stickerCenterX = (overlayRect.width * selectedSticker.x) / 100 + overlayRect.left;
        const stickerCenterY = (overlayRect.height * selectedSticker.y) / 100 + overlayRect.top;
        
        const currentDistance = Math.sqrt(
          Math.pow(e.clientX - stickerCenterX, 2) + Math.pow(e.clientY - stickerCenterY, 2)
        );
        
        const scaleFactor = currentDistance / resizeStartDistance;
        const newScale = Math.max(0.1, Math.min(3.0, resizeStartScale * scaleFactor));
        
        setStickers(
          stickers.map((s) =>
            s.id === selectedSticker.id ? { ...s, scale: newScale } : s
          )
        );
      } else if (isRotating) {
        const stickerCenterX = (overlayRect.width * selectedSticker.x) / 100 + overlayRect.left;
        const stickerCenterY = (overlayRect.height * selectedSticker.y) / 100 + overlayRect.top;
        
        const currentAngle = Math.atan2(
          e.clientY - stickerCenterY,
          e.clientX - stickerCenterX
        ) * (180 / Math.PI);
        
        const angleDiff = currentAngle - rotateStartAngle;
        let newRotation = rotateStartRotation + angleDiff;
        
        // Normalize to 0-360
        newRotation = ((newRotation % 360) + 360) % 360;
        
        setStickers(
          stickers.map((s) =>
            s.id === selectedSticker.id ? { ...s, rotation: newRotation } : s
          )
        );
      }
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (!isDragging && !isResizing && !isRotating) return;
      if (!selectedSticker || !overlayRef.current) return;
      
      e.preventDefault(); // Prevent scrolling

      if (isDragging && e.touches.length === 1) {
        const touch = e.touches[0];
        const newPos = pixelToPercent(touch.clientX - dragOffset.x, touch.clientY - dragOffset.y);
        setStickers(
          stickers.map((s) =>
            s.id === selectedSticker.id ? { ...s, x: newPos.x, y: newPos.y } : s
          )
        );
      } else if (isResizing && e.touches.length === 2) {
        const touch1 = e.touches[0];
        const touch2 = e.touches[1];
        const currentDistance = Math.sqrt(
          Math.pow(touch2.clientX - touch1.clientX, 2) + Math.pow(touch2.clientY - touch1.clientY, 2)
        );
        
        const scaleFactor = currentDistance / resizeStartDistance;
        const newScale = Math.max(0.1, Math.min(3.0, resizeStartScale * scaleFactor));
        
        setStickers(
          stickers.map((s) =>
            s.id === selectedSticker.id ? { ...s, scale: newScale } : s
          )
        );
      } else if (isRotating && e.touches.length === 1) {
        const touch = e.touches[0];
        const overlayRect = overlayRef.current.getBoundingClientRect();
        const stickerCenterX = (overlayRect.width * selectedSticker.x) / 100 + overlayRect.left;
        const stickerCenterY = (overlayRect.height * selectedSticker.y) / 100 + overlayRect.top;
        
        const currentAngle = Math.atan2(
          touch.clientY - stickerCenterY,
          touch.clientX - stickerCenterX
        ) * (180 / Math.PI);
        
        const angleDiff = currentAngle - rotateStartAngle;
        let newRotation = rotateStartRotation + angleDiff;
        
        // Normalize to 0-360
        newRotation = ((newRotation % 360) + 360) % 360;
        
        setStickers(
          stickers.map((s) =>
            s.id === selectedSticker.id ? { ...s, rotation: newRotation } : s
          )
        );
      }
    };

    const handleMouseUp = () => {
      setIsDragging(false);
      setIsResizing(false);
      setIsRotating(false);
    };

    const handleTouchEnd = () => {
      setIsDragging(false);
      setIsResizing(false);
      setIsRotating(false);
    };

    if (isDragging || isResizing || isRotating) {
      window.addEventListener("mousemove", handleMouseMove);
      window.addEventListener("mouseup", handleMouseUp);
      window.addEventListener("touchmove", handleTouchMove, { passive: false });
      window.addEventListener("touchend", handleTouchEnd);
    }

    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
      window.removeEventListener("touchmove", handleTouchMove);
      window.removeEventListener("touchend", handleTouchEnd);
    };
  }, [isDragging, isResizing, isRotating, selectedSticker, dragOffset, resizeStartDistance, resizeStartScale, rotateStartAngle, rotateStartRotation, stickers, pixelToPercent]);

  const handleDeleteSticker = (stickerId: string) => {
    setStickers(stickers.filter((s) => s.id !== stickerId));
    if (selectedSticker?.id === stickerId) {
      setSelectedSticker(null);
    }
  };

  const handleSave = async () => {
    if (isSaving) return;
    setIsSaving(true);
    setSaveError(null);
    // Close only once the save has actually finished. If it fails, stay open
    // with her edits in place so she can try again (critical #13).
    await savePhotoThenClose({
      save: async () => {
        let canvas = await createCanvasFromImage(photoSrc);

        if (selectedFilter === "polaroid") {
          canvas = applyPolaroidFilter(canvas);
        } else if (selectedFilter === "disposable") {
          canvas = applyDisposableFilter(canvas, dateStampLabel);
        } else if (selectedFilter !== "none") {
          canvas = applyFilter(canvas, selectedFilter, filterIntensity);
        }

        if (selectedFrame !== "none") {
          canvas = applyFrame(canvas, selectedFrame);
        }

        const ctx = canvas.getContext("2d");
        if (ctx && stickers.length > 0) {
          stickers.forEach((sticker) => {
            drawSticker(ctx, canvas, sticker);
          });
        }

        const finalDataURL = canvasToDataURL(canvas);

        await onSave({
          checkpointId,
          src: finalDataURL,
          filter: selectedFilter !== "none" ? selectedFilter : undefined,
          filterIntensity: selectedFilter !== "none" ? filterIntensity : undefined,
          frame: selectedFrame !== "none" ? selectedFrame : undefined,
          stickers: stickers.length > 0 ? stickers : undefined,
          caption: caption || undefined,
        });
      },
      close: onClose,
      onError: (error) => {
        console.error("Error saving photo:", error);
        setSaveError("The photo didn't save. Your edits are still here, so try again.");
      },
    });
    setIsSaving(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-sm">
      <motion.div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="photo-editor-title"
        tabIndex={-1}
        className="relative w-full max-w-4xl max-h-[90vh] overflow-y-auto overscroll-contain outline-none bg-surface border border-border shadow-[0_8px_30px_rgb(0,0,0,0.12)] p-2 rounded-xl"
        initial={{ scale: 0.8, y: 20 }}
        animate={{ scale: 1, y: 0 }}
      >
        <div className="p-4 bg-surface rounded-lg">
          {/* Header */}
          <div className="flex items-center justify-between mb-4">
            <h3
              id="photo-editor-title"
              className="font-serif text-xl md:text-2xl text-primary font-semibold"
              style={{
                letterSpacing: "0.02em",
              }}
            >
              Edit Photo
            </h3>
            <button
              onClick={onClose}
              disabled={isSaving}
              aria-label="Close editor"
              className="w-8 h-8 flex items-center justify-center bg-muted/20 border border-border hover:bg-muted/50 rounded-full transition-colors disabled:opacity-50 disabled:cursor-wait"
            >
              <X className="w-4 h-4 text-foreground/70" />
            </button>
          </div>

          {/* Preview */}
          <div className="mb-4 relative bg-black rounded-lg overflow-hidden border border-border" style={{ imageRendering: "pixelated" }}>
            <canvas
              ref={canvasRef}
              className="w-full h-auto max-h-[400px] object-contain"
              style={{ imageRendering: "pixelated" }}
            />
            {/* Interactive Sticker Overlay */}
            <div
              ref={overlayRef}
              className="absolute inset-0 pointer-events-none"
              onClick={(e) => {
                // Click outside to deselect
                if (e.target === e.currentTarget) {
                  setSelectedSticker(null);
                }
              }}
            >
              {stickers.map((sticker) => {
                const StickerComponent = stickerComponents[sticker.type];
                const isSelected = selectedSticker?.id === sticker.id;
                const baseSize = 48; // Base size in pixels
                const rotation = sticker.rotation || 0;
                
                return (
                  <div
                    key={sticker.id}
                    className="absolute pointer-events-auto cursor-move select-none"
                    style={{
                      left: `${sticker.x}%`,
                      top: `${sticker.y}%`,
                      transform: `translate(-50%, -50%) rotate(${rotation}deg) scale(${sticker.scale})`,
                      zIndex: isSelected ? 10 : 1,
                    }}
                    onClick={(e) => handleStickerClick(sticker, e)}
                    onMouseDown={(e) => handleStickerMouseDown(sticker, e)}
                    onTouchStart={(e) => handleStickerTouchStart(sticker, e)}
                  >
                    <div className="relative flex items-center justify-center">
                      <StickerComponent size={baseSize} />
                      {isSelected && (
                        <>
                          {/* Selection border with glow effect */}
                          <motion.div
                            className="absolute inset-0 border-2 rounded-sm"
                            style={{
                              width: `${baseSize}px`,
                              height: `${baseSize}px`,
                              transform: "translate(-50%, -50%)",
                              left: "50%",
                              top: "50%",
                              borderColor: "hsl(267, 83%, 60%)",
                              boxShadow: "0 0 8px rgba(138, 43, 226, 0.5), inset 0 0 8px rgba(138, 43, 226, 0.2)",
                            }}
                            animate={{
                              boxShadow: [
                                "0 0 8px rgba(138, 43, 226, 0.5), inset 0 0 8px rgba(138, 43, 226, 0.2)",
                                "0 0 12px rgba(138, 43, 226, 0.7), inset 0 0 8px rgba(138, 43, 226, 0.3)",
                                "0 0 8px rgba(138, 43, 226, 0.5), inset 0 0 8px rgba(138, 43, 226, 0.2)",
                              ],
                            }}
                            transition={{
                              duration: 2,
                              repeat: Infinity,
                              ease: "easeInOut",
                            }}
                          />
                          {/* Resize handles - enhanced with gradients and shadows */}
                          {[
                            { pos: "top-left", x: -baseSize / 2, y: -baseSize / 2, cursor: "nwse-resize" },
                            { pos: "top-right", x: baseSize / 2, y: -baseSize / 2, cursor: "nesw-resize" },
                            { pos: "bottom-left", x: -baseSize / 2, y: baseSize / 2, cursor: "nesw-resize" },
                            { pos: "bottom-right", x: baseSize / 2, y: baseSize / 2, cursor: "nwse-resize" },
                          ].map((handle) => (
                            <motion.div
                              key={handle.pos}
                              className="absolute cursor-pointer rounded-full flex items-center justify-center"
                              style={{
                                left: `calc(50% + ${handle.x}px)`,
                                top: `calc(50% + ${handle.y}px)`,
                                transform: "translate(-50%, -50%)",
                                width: "20px",
                                height: "20px",
                                background: "linear-gradient(135deg, hsl(267, 83%, 65%) 0%, hsl(267, 83%, 55%) 100%)",
                                border: "2px solid white",
                                boxShadow: "0 2px 6px rgba(0, 0, 0, 0.3), 0 0 8px rgba(138, 43, 226, 0.6)",
                                cursor: handle.cursor,
                              }}
                              whileHover={{
                                scale: 1.2,
                                boxShadow: "0 4px 10px rgba(0, 0, 0, 0.4), 0 0 12px rgba(138, 43, 226, 0.8)",
                              }}
                              whileTap={{ scale: 0.9 }}
                              onMouseDown={(e) => {
                                e.stopPropagation();
                                handleResizeMouseDown(sticker, e);
                              }}
                              onTouchStart={(e) => {
                                e.stopPropagation();
                                handleResizeTouchStart(sticker, e);
                              }}
                            >
                              {/* Inner dot indicator */}
                              <div
                                className="w-2 h-2 rounded-full bg-white"
                                style={{
                                  boxShadow: "inset 0 1px 2px rgba(0, 0, 0, 0.2)",
                                }}
                              />
                            </motion.div>
                          ))}
                          {/* Rotation handle - enhanced with better icon and styling */}
                          <motion.div
                            className="absolute cursor-grab active:cursor-grabbing rounded-full flex items-center justify-center"
                            style={{
                              left: "50%",
                              top: `calc(50% - ${baseSize / 2 + 24}px)`,
                              transform: "translate(-50%, -50%)",
                              width: "32px",
                              height: "32px",
                              background: "linear-gradient(135deg, hsl(267, 83%, 65%) 0%, hsl(267, 83%, 55%) 100%)",
                              border: "3px solid white",
                              boxShadow: "0 3px 8px rgba(0, 0, 0, 0.3), 0 0 10px rgba(138, 43, 226, 0.6)",
                            }}
                            whileHover={{
                              scale: 1.15,
                              rotate: 15,
                              boxShadow: "0 4px 12px rgba(0, 0, 0, 0.4), 0 0 14px rgba(138, 43, 226, 0.8)",
                            }}
                            whileTap={{ scale: 0.9 }}
                            animate={{
                              rotate: [0, 5, -5, 0],
                            }}
                            transition={{
                              rotate: {
                                duration: 2,
                                repeat: Infinity,
                                ease: "easeInOut",
                              },
                            }}
                            onMouseDown={(e) => {
                              e.stopPropagation();
                              handleRotateMouseDown(sticker, e);
                            }}
                            onTouchStart={(e) => {
                              e.stopPropagation();
                              handleRotateTouchStart(sticker, e);
                            }}
                          >
                            {/* Enhanced rotation icon */}
                            <svg
                              width="18"
                              height="18"
                              viewBox="0 0 18 18"
                              fill="none"
                              xmlns="http://www.w3.org/2000/svg"
                              className="text-white"
                            >
                              {/* Outer circle with arrow indicators */}
                              <circle
                                cx="9"
                                cy="9"
                                r="7"
                                stroke="white"
                                strokeWidth="1.5"
                                fill="none"
                              />
                              {/* Curved arrows */}
                              <path
                                d="M 9 2 Q 11 4, 11 6"
                                stroke="white"
                                strokeWidth="1.5"
                                strokeLinecap="round"
                                fill="none"
                              />
                              <path
                                d="M 11 6 L 9.5 5 L 9.5 7 Z"
                                fill="white"
                              />
                              <path
                                d="M 9 16 Q 7 14, 7 12"
                                stroke="white"
                                strokeWidth="1.5"
                                strokeLinecap="round"
                                fill="none"
                              />
                              <path
                                d="M 7 12 L 8.5 11 L 8.5 13 Z"
                                fill="white"
                              />
                              {/* Center dot */}
                              <circle
                                cx="9"
                                cy="9"
                                r="1.5"
                                fill="white"
                              />
                            </svg>
                          </motion.div>
                          {/* Connecting line from rotation handle to sticker */}
                          <div
                            className="absolute pointer-events-none"
                            style={{
                              left: "50%",
                              top: `calc(50% - ${baseSize / 2 + 4}px)`,
                              transform: "translateX(-50%)",
                              width: "2px",
                              height: "20px",
                              background: "linear-gradient(to top, hsl(267, 83%, 60%) 0%, transparent 100%)",
                              opacity: 0.6,
                            }}
                          />
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            {isProcessing && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/50 pointer-events-none">
                <div className="text-white font-medium text-sm">Processing...</div>
              </div>
            )}
          </div>

          {/* Filters */}
          <div className="mb-4">
            <label className="block font-medium text-sm text-foreground/80 mb-2">
              Filter
            </label>
            <div className="flex flex-wrap gap-2">
              {getAllFilters().map((filter) => (
                <button
                  key={filter}
                  onClick={() => setSelectedFilter(filter)}
                  className={`px-3 py-1.5 font-medium text-xs md:text-sm rounded-md border transition-all ${
                    selectedFilter === filter
                      ? "bg-primary border-primary text-primary-foreground shadow-sm"
                      : "bg-surface border-border text-foreground hover:bg-muted/50"
                  }`}
                >
                  {getFilterName(filter)}
                </button>
              ))}
              {SHOP_FILTERS.map(({ id, skuId, label }) => {
                const owned = isOwned(purchases, skuId);
                if (owned) {
                  return (
                    <button
                      key={id}
                      onClick={() => setSelectedFilter(id)}
                      className={`px-3 py-1.5 font-medium text-xs md:text-sm rounded-md border transition-all ${
                        selectedFilter === id
                          ? "bg-primary border-primary text-primary-foreground shadow-sm"
                          : "bg-surface border-border text-foreground hover:bg-muted/50"
                      }`}
                    >
                      {label}
                    </button>
                  );
                }
                return (
                  <motion.button
                    key={id}
                    type="button"
                    onClick={() => navigate("/trainer-card?tab=shop")}
                    whileTap={reduceMotion ? undefined : { scale: 0.96 }}
                    className="flex items-center gap-2 px-3 py-1.5 font-medium text-xs md:text-sm rounded-md border border-border bg-surface text-muted-foreground opacity-60 hover:opacity-90 transition-all"
                    aria-label={`${label} — locked, buy in the shop`}
                  >
                    <Lock className="w-4 h-4 text-muted-foreground" />
                    {label}
                    <span className="text-[11px] text-muted-foreground">{priceOf(skuId)}c</span>
                  </motion.button>
                );
              })}
            </div>
            {/* Filter Intensity Slider — shop filters are fixed-strength, no blend */}
            {selectedFilter !== "none" && !isShopFilter(selectedFilter) && (
              <div className="mt-4">
                <div className="flex items-center justify-between mb-2">
                  <label className="font-medium text-sm text-foreground/80">
                    Intensity
                  </label>
                  <span className="font-medium text-sm text-foreground/80">
                    {filterIntensity}%
                  </span>
                </div>
                <Slider
                  value={[filterIntensity]}
                  onValueChange={(value) => setFilterIntensity(value[0])}
                  min={0}
                  max={100}
                  step={1}
                  className="w-full"
                />
              </div>
            )}
          </div>

          {/* Frames */}
          <div className="mb-4">
            <label className="block font-medium text-sm text-foreground/80 mb-2">
              Frame
            </label>
            <div className="flex flex-wrap gap-2">
              {getAllFrames().map((frame) => (
                <button
                  key={frame}
                  onClick={() => setSelectedFrame(frame)}
                  className={`px-3 py-1.5 font-medium text-xs md:text-sm rounded-md border transition-all ${
                    selectedFrame === frame
                      ? "bg-primary border-primary text-primary-foreground shadow-sm"
                      : "bg-surface border-border text-foreground hover:bg-muted/50"
                  }`}
                >
                  {getFrameName(frame)}
                </button>
              ))}
            </div>
          </div>

          {/* Stickers */}
          <div className="mb-4">
            <div className="flex items-center justify-between mb-2">
              <label className="block font-medium text-sm text-foreground/80">
                Stickers ({stickers.length})
              </label>
              <button
                onClick={() => setShowStickerPicker(!showStickerPicker)}
                className="px-3 py-1.5 font-medium text-xs md:text-sm rounded-md bg-primary text-primary-foreground hover:bg-primary/90 transition-colors flex items-center gap-1 shadow-sm"
              >
                <Sparkles className="w-4 h-4" />
                Add
              </button>
            </div>
            {showStickerPicker && (
              <div className="mb-2">
                <StickerPicker
                  onStickerSelect={handleStickerSelect}
                  onClose={() => setShowStickerPicker(false)}
                />
              </div>
            )}
            {stickers.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {stickers.map((sticker) => (
                  <div
                    key={sticker.id}
                    className="relative px-3 py-1 bg-muted/30 border border-border rounded-md"
                  >
                    <div className="text-xs font-medium text-foreground/80">
                      {sticker.type}
                    </div>
                    <button
                      onClick={() => handleDeleteSticker(sticker.id)}
                      className="absolute -top-1.5 -right-1.5 w-4 h-4 bg-destructive text-destructive-foreground rounded-full flex items-center justify-center text-[10px] hover:bg-destructive/90"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Caption */}
          <div className="mb-6">
            <label className="block font-medium text-sm text-foreground/80 mb-2">
              Caption
            </label>
            <input
              type="text"
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Add a caption..."
              className="w-full px-4 py-2 font-medium text-sm md:text-base bg-surface border border-border rounded-md text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-primary transition-all"
            />
          </div>

          {saveError && (
            <p role="alert" className="mb-3 text-sm font-medium text-destructive">
              {saveError}
            </p>
          )}

          {/* Save button */}
          <motion.button
            onClick={handleSave}
            disabled={isProcessing || isSaving}
            className="w-full px-6 py-3 font-medium text-sm md:text-base rounded-lg bg-primary text-primary-foreground shadow hover:bg-primary/90 transition-all disabled:opacity-50 disabled:cursor-wait flex items-center justify-center gap-2"
            whileHover={!(isProcessing || isSaving) ? { scale: 1.02 } : {}}
            whileTap={!(isProcessing || isSaving) ? { scale: 0.98 } : {}}
          >
            <Save className="w-4 h-4" />
            {isSaving ? "Saving..." : "Save Photo"}
          </motion.button>
        </div>
      </motion.div>
    </div>
  );
};

export default PhotoEditor;

