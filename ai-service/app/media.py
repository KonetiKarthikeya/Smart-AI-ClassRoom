import wave


VIDEO_EXTENSIONS = {
    ".mp4", ".mov", ".avi", ".mkv", ".m4v", ".mpeg", ".mpg",
    ".3gp", ".webm", ".wmv", ".flv", ".ts", ".mts", ".m2ts", ".vob",
}


def extract_video_audio(video_path, wav_path):
    """Decode a video's audio stream to mono 16 kHz PCM WAV using PyAV."""
    import av

    with av.open(str(video_path)) as container:
        if not container.streams.audio:
            raise ValueError("The uploaded video does not contain an audio track.")

        resampler = av.AudioResampler(
            format="s16",
            layout="mono",
            rate=16000,
        )

        with wave.open(str(wav_path), "wb") as output:
            output.setnchannels(1)
            output.setsampwidth(2)
            output.setframerate(16000)

            for frame in container.decode(audio=0):
                for converted in resampler.resample(frame):
                    output.writeframes(converted.to_ndarray().tobytes())

            for converted in resampler.resample(None):
                output.writeframes(converted.to_ndarray().tobytes())

            if output.getnframes() == 0:
                raise ValueError("No audio could be extracted from the video.")
