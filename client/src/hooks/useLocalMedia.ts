import { useCallback, useEffect, useState } from 'react';

export function useLocalMedia() {
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);

  const request = useCallback(async () => {
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      setStream(s);
      setError(null);
      setMicOn(true);
      setCamOn(true);
    } catch (e) {
      setError((e as Error).message || 'Could not access camera/mic');
    }
  }, []);

  useEffect(() => {
    void request();
  }, [request]);

  useEffect(() => () => stream?.getTracks().forEach((t) => t.stop()), [stream]);

  const toggleMic = () => {
    stream?.getAudioTracks().forEach((t) => (t.enabled = !micOn));
    setMicOn(!micOn);
  };
  const toggleCam = () => {
    stream?.getVideoTracks().forEach((t) => (t.enabled = !camOn));
    setCamOn(!camOn);
  };
  return { stream, error, micOn, camOn, toggleMic, toggleCam, retry: request };
}
