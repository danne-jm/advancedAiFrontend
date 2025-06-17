import React, { useEffect, useRef, useState } from "react";

const Pronunciation: React.FC = () => {
  const [isRecording, setIsRecording] = useState(false);
  const [audioURL, setAudioURL] = useState<string | null>(null);
  const [recordingTime, setRecordingTime] = useState(0);
  const [permissionGranted, setPermissionGranted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [currentSentence, setCurrentSentence] = useState<string>("");
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [scoreResult, setScoreResult] = useState<ScoreResult | null>(null);
  const [language, setLanguage] = useState<string>("en");

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  const API_URL = 'http://127.0.0.1:3001';

  type ScoreResult = {
    pronunciation_accuracy: number;
    recording_transcript: string;
    real_transcript: string;
    is_letter_correct_all_words: string;
  };

  // Check for media permissions
  useEffect(() => {
    const checkPermissions = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
        });
        setPermissionGranted(true);
        // Stop all tracks to release the microphone
        stream.getTracks().forEach((track) => track.stop());
      } catch (err) {
        console.error("Error checking microphone permissions:", err);
        setError(
          "Microphone permission denied. Please allow microphone access."
        );
        setPermissionGranted(false);
      }
    };

    checkPermissions();

    // Cleanup function
    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
      }
    };
  }, []);

  const getNewSentence = async () => {
    setError(null);
    setScoreResult(null);
    setAudioURL(null);
    setAudioBlob(null);
    
    try {
      const response = await fetch(`${API_URL}/get_sample`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ language: language })
      });
      
      if (!response.ok) {
        throw new Error('Failed to fetch sentence');
      }
      
      const data = await response.json();
      setCurrentSentence(data.sentence);
    } catch (err) {
      console.error("Error fetching sentence:", err);
      setError("Error fetching sentence. Is the server running?");
    }
  };

  const startRecording = async () => {
    try {
      // Reset states
      setAudioURL(null);
      setAudioBlob(null);
      setRecordingTime(0);
      setScoreResult(null);
      
      audioChunksRef.current = [];

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaRecorderRef.current = new MediaRecorder(stream);

      mediaRecorderRef.current.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorderRef.current.onstop = () => {
        const newAudioBlob = new Blob(audioChunksRef.current, {
          type: "audio/webm",
        });
        const url = URL.createObjectURL(newAudioBlob);
        setAudioURL(url);
        setAudioBlob(newAudioBlob);

        // Release microphone
        stream.getTracks().forEach((track) => track.stop());
      };

      // Start recording
      mediaRecorderRef.current.start();
      setIsRecording(true);

      // Start timer
      timerRef.current = setInterval(() => {
        setRecordingTime((prevTime) => prevTime + 1);
      }, 1000);
    } catch (err) {
      console.error("Error starting recording:", err);
      setError(
        "Could not start recording. Please check microphone permissions."
      );
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);

      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    }
  };

  const formatTime = (seconds: number): string => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, "0")}:${secs
      .toString()
      .padStart(2, "0")}`;
  };

  const handleSubmit = async () => {
    if (!audioBlob || !currentSentence) {
      setError("No recording or sentence available. Please record yourself first.");
      return;
    }

    setError(null);
    setIsSubmitting(true);

    try {
      // Convert audio blob to base64
      const reader = new FileReader();
      reader.readAsDataURL(audioBlob);
      
      reader.onloadend = async () => {
        const base64String = reader.result as string;
        
        const payload = {
          language: language,
          text: currentSentence,
          audio: base64String
        };

        try {
          const response = await fetch(`${API_URL}/score_pronunciation`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
          });

          if (!response.ok) {
            const errorData = await response.json();
            throw new Error(errorData.error || 'Unknown error');
          }

          const result = await response.json();
          setScoreResult(result);
        } catch (err) {
          console.error("Error submitting pronunciation:", err);
          setError(`Failed to submit your pronunciation. ${err.message}`);
        } finally {
          setIsSubmitting(false);
        }
      };
    } catch (err) {
      console.error("Error processing audio:", err);
      setError("Failed to process audio file.");
      setIsSubmitting(false);
    }
  };

  const renderColoredText = (text: string, correctness: string) => {
    const words = text.split(' ');
    const correctnessWords = correctness.split(' ');
    
    return words.map((word, wordIndex) => {
      const wordCorrectness = correctnessWords[wordIndex] || '';
      const letters = word.split('').map((letter, letterIndex) => {
        const isCorrect = wordCorrectness[letterIndex] === '1';
        return (
          <span
            key={letterIndex}
            className={isCorrect ? 'text-emerald-600 font-bold' : 'text-red-500 font-bold line-through'}
          >
            {letter}
          </span>
        );
      });
      
      return (
        <span key={wordIndex}>
          {letters}
          {wordIndex < words.length - 1 ? ' ' : ''}
        </span>
      );
    });
  };

  return (
    <div className="min-h-screen bg-white p-4">
      <div className="max-w-7xl mx-auto">
        <h1 className="text-2xl font-bold text-emerald-600 mb-6">
          Pronunciation Practice
        </h1>

        <div className="bg-white rounded-xl shadow-md p-8">
          {error && (
            <div className="bg-red-50 text-red-600 p-3 rounded-lg text-sm mb-6">
              {error}
            </div>
          )}

          {/* Language selector and get sentence controls */}
          <div className="mb-6 flex items-center justify-center space-x-4">
            <label htmlFor="languageSelect" className="text-sm font-medium text-gray-700">
              Language:
            </label>
            <select
              id="languageSelect"
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
            >
              <option value="en">English</option>
              <option value="fr">French (Français)</option>
            </select>
            <button
              onClick={getNewSentence}
              className="px-4 py-2 bg-emerald-600 text-white rounded-lg text-sm hover:bg-emerald-700"
            >
              Get New Sentence
            </button>
          </div>

          {/* Sentence to read */}
          {currentSentence && (
            <div className="mb-8 p-4 bg-emerald-50 rounded-lg">
              <h2 className="text-sm uppercase font-medium text-emerald-700 mb-2">Say this sentence:</h2>
              <p className="text-lg text-slate-800">{currentSentence}</p>
            </div>
          )}

          {currentSentence === "" && (
            <div className="mb-8 p-4 bg-gray-50 rounded-lg">
              <p className="text-lg text-gray-500 text-center">Click "Get New Sentence" to start.</p>
            </div>
          )}

          <div className="flex flex-col items-center justify-center space-y-6">
            {/* Recording status indicator */}
            <div className="flex items-center justify-center w-32 h-32 rounded-full bg-gray-100">
              {isRecording ? (
                <div className="w-16 h-16 rounded-full bg-red-500 animate-pulse flex items-center justify-center text-white">
                  <span className="text-xs font-medium">
                    {formatTime(recordingTime)}
                  </span>
                </div>
              ) : (
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  className="h-16 w-16 text-gray-400"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z"
                  />
                </svg>
              )}
            </div>

            {/* Recording controls */}
            <div className="flex space-x-4">
              {!isRecording ? (
                <button
                  onClick={startRecording}
                  disabled={!permissionGranted || !currentSentence}
                  className="px-6 py-2 bg-emerald-600 text-white rounded-lg disabled:bg-gray-300 disabled:cursor-not-allowed hover:bg-emerald-700"
                >
                  Record
                </button>
              ) : (
                <button
                  onClick={stopRecording}
                  className="px-6 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700"
                >
                  Stop
                </button>
              )}
            </div>

            {/* Audio playback */}
            {audioURL && (
              <div className="w-full mt-6">
                <h3 className="text-lg font-medium text-gray-700 mb-2">
                  Your Recording
                </h3>
                <audio controls className="w-full" src={audioURL}>
                  Your browser does not support the audio element.
                </audio>
                
                {/* Submit button */}
                <div className="mt-4">
                  <button
                    onClick={handleSubmit}
                    disabled={isSubmitting || !audioBlob}
                    className="w-full px-6 py-3 bg-emerald-600 text-white rounded-lg disabled:bg-gray-300 disabled:cursor-not-allowed hover:bg-emerald-700"
                  >
                    {isSubmitting ? (
                      <div className="flex items-center justify-center space-x-2">
                        <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                        <span>Processing...</span>
                      </div>
                    ) : "Submit Pronunciation"}
                  </button>
                </div>
              </div>
            )}

            {/* Score result */}
            {scoreResult && (
              <div className="w-full mt-6 bg-white rounded-xl shadow-md">
                {/* Header with overall score */}
                <div className="p-6 bg-emerald-50 border-b border-emerald-100 rounded-t-xl">
                  <h3 className="text-2xl font-bold text-emerald-700 text-center">
                    Overall Score: {scoreResult.pronunciation_accuracy}%
                  </h3>
                </div>
                
                {/* What the AI heard */}
                <div className="p-6 border-b border-gray-100">
                  <h4 className="text-lg font-semibold text-slate-800 mb-3">
                    What the AI heard:
                  </h4>
                  <p className="text-lg italic text-slate-600 bg-gray-50 p-4 rounded-lg">
                    "{scoreResult.recording_transcript}"
                  </p>
                </div>
                
                {/* Letter-by-letter analysis */}
                <div className="p-6">
                  <h4 className="text-lg font-semibold text-slate-800 mb-3">
                    Letter-by-letter Analysis:
                  </h4>
                  <div className="text-2xl leading-relaxed tracking-wide bg-gray-50 p-4 rounded-lg">
                    {renderColoredText(scoreResult.real_transcript, scoreResult.is_letter_correct_all_words)}
                  </div>
                  <div className="mt-4 text-sm text-gray-600">
                    <span className="text-emerald-600 font-bold">Green letters</span> are pronounced correctly, 
                    <span className="text-red-500 font-bold"> red crossed-out letters</span> need improvement.
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default Pronunciation;