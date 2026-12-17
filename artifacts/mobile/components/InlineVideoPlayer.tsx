import { useEffect, useRef } from "react";
import { StyleSheet } from "react-native";
import { useVideoPlayer, VideoView } from "expo-video";
/** Mounted only after a tap and a capability check; hook releases the player on close. */
export default function InlineVideoPlayer({
  uri,
  onError,
}: {
  uri: string;
  onError: () => void;
}) {
  const started = useRef(false);
  const player = useVideoPlayer({ uri }, (p) => {
    p.loop = false;
    p.play();
  });
  useEffect(() => {
    // Web attaches its video element in the child view's mount effect. A setup
    // or first-frame callback can precede that attachment, so start here once.
    if (!started.current) {
      started.current = true;
      player.play();
    }
    const listener = player.addListener("statusChange", (event) => {
      if (event.status === "error") onError();
    });
    if (player.status === "error") onError();
    return () => {
      listener.remove();
      // The native hook may already have released the object. Web still needs
      // an explicit pause before its detached element is collected.
      try {
        player.pause();
      } catch {}
    };
  }, [player, onError]);
  return (
    <VideoView
      player={player}
      nativeControls
      allowsPictureInPicture={false}
      contentFit="contain"
      style={StyleSheet.absoluteFill}
    />
  );
}
