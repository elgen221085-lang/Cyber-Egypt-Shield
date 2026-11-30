/**
 * ==========================================================================
 * درع مصر الرقمي | Digital Egypt Shield
 * المحرك البرمجي المتكامل للعبة (الإصدار المحسن للنطق ونظام المكفوفين)
 * ==========================================================================
 */

(function () {
    'use strict';

    // التحقق من تحميل مصفوفة الأسئلة الأصلية
    if (!window.gameData || !Array.isArray(window.gameData) || window.gameData.length === 0) {
        console.error("خطأ حرج: لم يتم العثور على مصفوفة الأسئلة gameData!");
        document.addEventListener('DOMContentLoaded', () => {
            const container = document.getElementById('game-view');
            if (container) {
                container.innerHTML = `
                    <div style="text-align:center; padding:40px; color:#ff0055;">
                        <h2>⚠️ تعذر تحميل بنك بيانات اللعبة</h2>
                        <p>تأكد من وجود ملف game_data.js في نفس المجلد وتشغيله بشكل سليم.</p>
                    </div>`;
            }
        });
        return;
    }

    // -------------------------------------------------------------------------
    // 1. مولد المؤثرات الصوتية التخليقي (Web Audio API Synthesizer)
    // -------------------------------------------------------------------------
    class SoundEngine {
        constructor() {
            this.ctx = null;
            this.isMuted = false;
        }

        initContext() {
            if (!this.ctx) {
                const AudioCtx = window.AudioContext || window.webkitAudioContext;
                if (AudioCtx) {
                    this.ctx = new AudioCtx();
                }
            }
            if (this.ctx && this.ctx.state === 'suspended') {
                this.ctx.resume();
            }
        }

        playTone(freq, type = 'sine', duration = 0.2, gainValue = 0.2, delay = 0) {
            if (this.isMuted) return;
            try {
                this.initContext();
                if (!this.ctx) return;

                const osc = this.ctx.createOscillator();
                const gain = this.ctx.createGain();

                osc.type = type;
                osc.frequency.setValueAtTime(freq, this.ctx.currentTime + delay);

                gain.gain.setValueAtTime(0, this.ctx.currentTime + delay);
                gain.gain.linearRampToValueAtTime(gainValue, this.ctx.currentTime + delay + 0.02);
                gain.gain.exponentialRampToValueAtTime(0.0001, this.ctx.currentTime + delay + duration);

                osc.connect(gain);
                gain.connect(this.ctx.destination);

                osc.start(this.ctx.currentTime + delay);
                osc.stop(this.ctx.currentTime + delay + duration);
            } catch (e) {
                console.warn("تعذر تشغيل النغمة الصوتية:", e);
            }
        }

        playCorrect() {
            this.playTone(587.33, 'sine', 0.15, 0.25, 0);
            this.playTone(880.00, 'sine', 0.25, 0.3, 0.12);
        }

        playWrong() {
            this.playTone(160, 'sawtooth', 0.25, 0.2, 0);
            this.playTone(130, 'sawtooth', 0.3, 0.2, 0.1);
        }

        playFanfare() {
            const notes = [523.25, 659.25, 783.99, 1046.50];
            notes.forEach((freq, i) => {
                this.playTone(freq, 'triangle', 0.22, 0.3, i * 0.12);
            });
        }

        playShieldAward() {
            const melody = [440, 554.37, 659.25, 880, 1108.73];
            melody.forEach((freq, i) => {
                this.playTone(freq, 'sine', 0.3, 0.35, i * 0.14);
            });
        }
    }

    // -------------------------------------------------------------------------
    // 2. محرك التوجيه الصوتي المنظم بطابور النطق (Sequential Speech Queue)
    // -------------------------------------------------------------------------
    class VoiceAccessibility {
        constructor() {
            this.synth = window.speechSynthesis || null;
            this.arabicVoice = null;
            this.hasArabicVoice = false;
            this.voicesLoaded = false;

            // طابور النطق المنظم
            this.queue = [];
            this.isProcessingQueue = false;
            this.isPaused = false;
            this.activeUtterances = []; // لمنع Garbage Collection في Chrome
            this.currentSequenceId = 0;

            this.initVoices();
        }

        initVoices() {
            if (!this.synth) return;

            const detectVoices = () => {
                const voices = this.synth.getVoices();
                if (!voices || voices.length === 0) return;

                this.voicesLoaded = true;

                // 1. البحث عن صوت مصري أصلي ar-EG
                let selectedVoice = voices.find(v => {
                    const l = (v.lang || '').toLowerCase().replace('_', '-');
                    return l === 'ar-eg';
                });

                // 2. البحث عن أي صوت عربي ar-* أو يحمل اسماً عربياً
                if (!selectedVoice) {
                    selectedVoice = voices.find(v => {
                        const l = (v.lang || '').toLowerCase();
                        const n = (v.name || '').toLowerCase();
                        return l.startsWith('ar') || n.includes('arabic') || n.includes('عربي') || 
                               n.includes('hoda') || n.includes('salma') || n.includes('shakir') || n.includes('naayf');
                    });
                }

                if (selectedVoice) {
                    this.arabicVoice = selectedVoice;
                    this.hasArabicVoice = true;
                    this.hideVoiceWarning();
                } else {
                    this.arabicVoice = null;
                    this.hasArabicVoice = false;
                    this.showVoiceWarning();
                }
            };

            // تشغيل الكشف المبدئي
            detectVoices();

            // الاستماع للحدث voiceschanged الضروري في Google Chrome
            if (this.synth.onvoiceschanged !== undefined) {
                this.synth.onvoiceschanged = () => {
                    detectVoices();
                };
            }
        }

        showVoiceWarning() {
            const warnBox = document.getElementById('voice-warning-container');
            if (warnBox) {
                warnBox.innerHTML = `
                    <div class="voice-warning-banner">
                        <span class="voice-warning-icon">⚠️</span>
                        <div>
                            <strong>تنبيه نطق لغة عربية:</strong> لم يتم العثور على صوت عربي مخصص في متصفحك أو نظام Windows.
                            <br><small>لتفعيل النطق العربي الطبيعي، يرجى تشغيل الإنترنت لتحميل الصوت السحابي في Chrome/Edge، أو تثبيت حزمة «العربية (مصر)» من إعدادات Windows (Settings ⬅️ Time & Language ⬅️ Speech ⬅️ Add voices).</small>
                        </div>
                    </div>
                `;
                warnBox.style.display = 'block';
            }
        }

        hideVoiceWarning() {
            const warnBox = document.getElementById('voice-warning-container');
            if (warnBox) {
                warnBox.style.display = 'none';
            }
        }

        cleanSentence(text) {
            if (!text) return '';
            return text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        }

        isSpeakable(text) {
            if (!text) return false;
            // التحقق من وجود حروف أو أرقام صالحة للنطق (تجنب علامات الترقيم المعزولة)
            return /[^\s.،!؟\n\-_:;()«»"'[\]]/.test(text);
        }

        // تقسيم الشروحات الطويلة فقط دون عزل علامات الترقيم
        chunkExplanation(text) {
            if (!text) return [];
            const clean = this.cleanSentence(text);
            if (!this.isSpeakable(clean)) return [];

            // إذا كان النص معتدل الطول لا داعي لتجزئته
            if (clean.length <= 140) {
                return [clean];
            }

            // التقسيم وفق حدود الجمل مع الاحتفاظ بعلامة الترقيم ملتصقة بالجملة السابقة دائماً
            const rawSentences = clean.match(/[^.،!؟\n]+[.،!؟\n]*/g) || [clean];
            const chunks = [];
            let current = '';

            for (let i = 0; i < rawSentences.length; i++) {
                const s = rawSentences[i].trim();
                if (!this.isSpeakable(s)) continue;

                if ((current + ' ' + s).length <= 140) {
                    current = current ? (current + ' ' + s) : s;
                } else {
                    if (current && this.isSpeakable(current)) {
                        chunks.push(current);
                    }
                    current = s;
                }
            }

            if (current && this.isSpeakable(current)) {
                chunks.push(current);
            }

            return chunks.length > 0 ? chunks : [clean];
        }

        // طابور نطق تسلسلي مع حماية ضد التجمد وعدم عزل علامات الترقيم
        speakSequence(items, shouldChunk = false, onComplete = null) {
            // معالجة احتمالية تمرير دالة onComplete كمعامل ثانٍ
            if (typeof shouldChunk === 'function') {
                onComplete = shouldChunk;
                shouldChunk = false;
            }

            if (!items || items.length === 0) {
                if (onComplete) onComplete();
                return;
            }

            // إرسال النص الأول لقارئ الشاشة المساعد فوراً
            const firstClean = this.cleanSentence(items[0]);
            const srElem = document.getElementById('sr-announcer');
            if (srElem && firstClean) srElem.innerText = firstClean;

            // شرط المستخدم الصارم: عدم استخدام صوت أجنبي لنطق النص العربي
            if (!this.synth || !this.hasArabicVoice) {
                console.warn("تم تعليق النطق الصوتي لعدم توفر صوت عربي رسمي مثبت.");
                if (onComplete) onComplete();
                return;
            }

            // توليد معرف تسلسل جديد لإلغاء أي تسلسل سابق بأمان
            this.currentSequenceId++;
            const seqId = this.currentSequenceId;

            this.stopInternal();

            const flattenedQueue = [];
            items.forEach((itm) => {
                if (!itm) return;
                if (shouldChunk) {
                    const chunks = this.chunkExplanation(itm);
                    chunks.forEach(chk => {
                        if (this.isSpeakable(chk)) flattenedQueue.push(chk);
                    });
                } else {
                    const clean = this.cleanSentence(itm);
                    if (this.isSpeakable(clean)) flattenedQueue.push(clean);
                }
            });

            if (flattenedQueue.length === 0) {
                if (onComplete) onComplete();
                return;
            }

            this.queue = flattenedQueue;
            this.isProcessingQueue = true;
            this.processQueue(seqId, onComplete);
        }

        processQueue(seqId, onComplete) {
            // إلغاء أي مؤقت سابق
            if (this.watchdogTimer) {
                clearTimeout(this.watchdogTimer);
                this.watchdogTimer = null;
            }

            if (seqId !== this.currentSequenceId) return; // تم إلغاء هذا التسلسل

            if (this.queue.length === 0) {
                this.isProcessingQueue = false;
                this.activeUtterances = [];
                if (onComplete) onComplete();
                return;
            }

            const currentText = this.queue.shift();
            // فحص أمان إضافي: تجاوز أي عنصر فارغ أو علامات ترقيم بحتة
            if (!this.isSpeakable(currentText)) {
                this.processQueue(seqId, onComplete);
                return;
            }

            const utter = new SpeechSynthesisUtterance(currentText);

            if (this.arabicVoice) {
                utter.voice = this.arabicVoice;
            }
            utter.lang = 'ar-EG';
            utter.rate = 0.95;
            utter.pitch = 1.0;

            // الاحتفاظ بالمرجع لمنع Garbage Collection
            this.activeUtterances = [utter];

            // مؤشر الحماية لمنع التنفيذ المزدوج بين onend ومؤقت الأمان
            let isItemFinished = false;

            const advanceQueue = () => {
                if (isItemFinished) return;
                isItemFinished = true;

                if (this.watchdogTimer) {
                    clearTimeout(this.watchdogTimer);
                    this.watchdogTimer = null;
                }

                if (seqId === this.currentSequenceId) {
                    this.processQueue(seqId, onComplete);
                }
            };

            utter.onend = () => {
                advanceQueue();
            };

            utter.onerror = (e) => {
                console.warn("تنبيه في نطق الجملة:", e);
                advanceQueue();
            };

            // مؤقت أمان سخي لمنع تجمد المتصفح في حال فشل حدث onend
            // يُحسب بمعدل 8 أحرف لكل ثانية + 5 ثوانٍ إضافية لحماية القراءة الطبيعية
            const safeTimeoutMs = Math.max(6000, Math.floor((currentText.length / 8) * 1000) + 5000);
            this.watchdogTimer = setTimeout(() => {
                if (!isItemFinished && !this.isPaused && seqId === this.currentSequenceId) {
                    console.warn("تنبيه: تفعيل مؤقت الأمان لتخطي تعليق المتصفح والانتقال للعنصر التالي.");
                    advanceQueue();
                }
            }, safeTimeoutMs);

            // إنعاش المحرك إذا كان معلقاً في Chrome
            if (this.synth.paused) {
                this.synth.resume();
            }

            this.synth.speak(utter);
        }

        pause() {
            if (this.synth && this.synth.speaking && !this.isPaused) {
                this.synth.pause();
                this.isPaused = true;
                return true;
            }
            return false;
        }

        resume() {
            if (this.synth && this.isPaused) {
                this.synth.resume();
                this.isPaused = false;
                return true;
            }
            return false;
        }

        togglePause() {
            if (this.isPaused) {
                this.resume();
                return "resumed";
            } else {
                this.pause();
                return "paused";
            }
        }

        stop() {
            this.currentSequenceId++;
            this.stopInternal();
        }

        stopInternal() {
            if (this.watchdogTimer) {
                clearTimeout(this.watchdogTimer);
                this.watchdogTimer = null;
            }
            this.queue = [];
            this.isProcessingQueue = false;
            this.isPaused = false;
            this.activeUtterances = [];
            if (this.synth) {
                this.synth.cancel();
            }
        }
    }

    // -------------------------------------------------------------------------
    // 3. المحرك الرئيسي للعبة (Game Application Engine)
    // -------------------------------------------------------------------------
    class GameEngine {
        constructor() {
            this.stages = window.gameData;
            this.sound = new SoundEngine();
            this.voice = new VoiceAccessibility();

            // مؤشرات الحالة العامة
            this.currentStageIdx = 0;
            this.currentQuestIdx = 0;
            this.stageScore = 0;
            this.totalScore = 0;
            this.firstTry = true;
            this.isQuestionAnswered = false;

            // خيارات السؤال الحالي بعد الخلط
            this.currentShuffledOptions = [];
            this.blindFocusIdx = 0;

            // إعدادات النفاذية والتقدم (تحميل من التخزين المحلي)
            this.isBlindMode = false;
            this.hasCompletedBlindTutorial = false; // شرط إكمال الدرس الصوتي الإجباري
            this.isInTutorial = false;
            this.tutorialPracticeAnswered = false;

            this.unlockedStage = 0; // المستوى المفتوح (0 = المستوى الأول)
            this.stageHighScores = new Array(10).fill(0);
            this.unlockedShields = { 3: false, 6: false, 9: false, 10: false };
            this.playerName = "بطل مصر السيبراني";

            this.loadState();
            this.bindKeyboardControls();
        }

        // --- حفظ وتحميل التقدم في LocalStorage ---
        saveState() {
            try {
                const state = {
                    unlockedStage: this.unlockedStage,
                    stageHighScores: this.stageHighScores,
                    unlockedShields: this.unlockedShields,
                    isBlindMode: this.isBlindMode,
                    hasCompletedBlindTutorial: this.hasCompletedBlindTutorial,
                    isMuted: this.sound.isMuted,
                    playerName: this.playerName
                };
                localStorage.setItem('CyberEgyptShield_Save', JSON.stringify(state));
            } catch (e) {
                console.warn("تعذر الحفظ في localStorage:", e);
            }
            this.updateHUD();
        }

        loadState() {
            try {
                const raw = localStorage.getItem('CyberEgyptShield_Save');
                if (raw) {
                    const parsed = JSON.parse(raw);
                    if (typeof parsed.unlockedStage === 'number') this.unlockedStage = Math.min(Math.max(parsed.unlockedStage, 0), 9);
                    if (Array.isArray(parsed.stageHighScores) && parsed.stageHighScores.length === 10) this.stageHighScores = parsed.stageHighScores;
                    if (parsed.unlockedShields) this.unlockedShields = Object.assign(this.unlockedShields, parsed.unlockedShields);
                    if (typeof parsed.isBlindMode === 'boolean') this.isBlindMode = parsed.isBlindMode;
                    if (typeof parsed.hasCompletedBlindTutorial === 'boolean') this.hasCompletedBlindTutorial = parsed.hasCompletedBlindTutorial;
                    if (typeof parsed.isMuted === 'boolean') this.sound.isMuted = parsed.isMuted;
                    if (parsed.playerName) this.playerName = parsed.playerName;
                }
            } catch (e) {
                console.warn("تعذر تحميل البيانات من localStorage:", e);
            }
            this.calculateTotalScore();
        }

        calculateTotalScore() {
            this.totalScore = this.stageHighScores.reduce((sum, s) => sum + s, 0);
        }

        resetProgress() {
            if (confirm("هل أنت متأكد من رغبتك في تصفير جميع نقاط ومستويات اللعبة وإعادة ضبط درس المكفوفين؟")) {
                try {
                    localStorage.removeItem('CyberEgyptShield_Save');
                } catch (e) {}
                this.unlockedStage = 0;
                this.stageHighScores = new Array(10).fill(0);
                this.unlockedShields = { 3: false, 6: false, 9: false, 10: false };
                this.hasCompletedBlindTutorial = false;
                this.currentStageIdx = 0;
                this.currentQuestIdx = 0;
                this.stageScore = 0;
                this.totalScore = 0;
                this.saveState();
                this.showLevelsMap();
                alert("تم تصفير تقدم اللعبة بنجاح! حظاً موفقاً في رحلتك الجديدة.");
            }
        }

        // --- شاشة البداية والتوجيه المباشر ---
        startFromSplash(isBlindChosen = false) {
            this.sound.initContext();
            this.isBlindMode = isBlindChosen;
            this.saveState();

            const splash = document.getElementById('splash-screen');
            if (splash) {
                splash.style.opacity = '0';
                setTimeout(() => {
                    splash.style.display = 'none';
                    if (isBlindChosen) {
                        // بدء درس المكفوفين الإجباري فوراً
                        this.startBlindTutorial(false);
                    } else {
                        this.showLevelsMap();
                    }
                }, 400);
            }
        }

        // --- تحديث عناصر شريط الرأس (HUD) ---
        updateHUD() {
            this.calculateTotalScore();
            const lvlElem = document.getElementById('hud-current-level');
            const scoreElem = document.getElementById('hud-score');
            const progElem = document.getElementById('hud-progress-bar');
            const modeBtn = document.getElementById('btn-mode-toggle');
            const soundBtn = document.getElementById('btn-sound-toggle');
            const speechBtn = document.getElementById('btn-speech-control');
            const shieldsCount = document.getElementById('unlocked-shields-count');

            if (lvlElem) lvlElem.innerText = (this.currentStageIdx + 1);
            if (scoreElem) scoreElem.innerText = this.totalScore;
            if (progElem) {
                const passedCount = this.stageHighScores.filter(s => s >= 70).length;
                progElem.style.width = (passedCount * 10) + "%";
            }
            if (modeBtn) {
                if (this.isBlindMode) {
                    modeBtn.innerHTML = "🎧 الوضع: مكفوفين";
                    modeBtn.classList.add('active-mode');
                } else {
                    modeBtn.innerHTML = "👁️ الوضع: مبصرين";
                    modeBtn.classList.remove('active-mode');
                }
            }
            if (soundBtn) {
                soundBtn.innerHTML = this.sound.isMuted ? "🔇 الصوت: مكتوم" : "🔊 الصوت: مفعل";
            }
            if (speechBtn) {
                speechBtn.innerHTML = this.voice.isPaused ? "▶️ استئناف النطق" : "⏸️ إيقاف النطق";
            }
            if (shieldsCount) {
                const count = Object.values(this.unlockedShields).filter(Boolean).length;
                shieldsCount.innerText = count;
            }
        }

        // --- التحكم بالنطق الصوتي (إيقاف مؤقت / استئناف / إعادة) ---
        toggleSpeechPause() {
            const state = this.voice.togglePause();
            this.updateHUD();
            if (state === "paused") {
                console.log("تم إيقاف النطق الصوتي مؤقتاً.");
            } else {
                console.log("تم استئناف النطق الصوتي.");
            }
        }

        repeatCurrentSpeech() {
            if (this.isInTutorial) {
                this.readTutorialSequence();
            } else {
                const arena = document.getElementById('arena-question-container');
                if (arena) {
                    this.readQuestionSequence();
                } else {
                    this.showLevelsMap();
                }
            }
        }

        // --- تبديل وضع اللعب بين المكفوفين والمبصرين ---
        toggleBlindMode() {
            this.isBlindMode = !this.isBlindMode;
            this.saveState();

            if (this.isBlindMode && !this.hasCompletedBlindTutorial) {
                // إذا لم يكن قد أتم الدرس، يلزم خوضه فوراً
                this.startBlindTutorial(false);
                return;
            }

            const msg = this.isBlindMode ? 
                "تم تفعيل وضع المكفوفين. تم تخصيص خيارين مع التوجيه الصوتي والتحكم بالأزرار." : 
                "تم تفعيل وضع المبصرين. تم تفعيل الخيارات الثلاثة الكاملة والواجهة المرئية.";
            
            this.voice.speakSequence([msg]);
            this.updateHUD();

            const arena = document.getElementById('arena-question-container');
            if (arena && !this.isQuestionAnswered) {
                this.renderCurrentQuestion();
            }
        }

        toggleSound() {
            this.sound.isMuted = !this.sound.isMuted;
            this.saveState();
            this.updateHUD();
            if (!this.sound.isMuted) {
                this.sound.playCorrect();
            }
        }

        // =========================================================================
        // 4. درس المكفوفين الإجباري وسؤال التدريب التفاعلي (Mandatory Blind Tutorial)
        // =========================================================================
        startBlindTutorial(isManualReplay = false) {
            this.isInTutorial = true;
            this.tutorialPracticeAnswered = false;
            this.blindFocusIdx = 0;
            this.voice.stop();
            this.updateHUD();

            const container = document.getElementById('game-view');
            if (!container) return;

            container.innerHTML = `
                <div class="tutorial-card" role="region" aria-label="درس المكفوفين الصوتي الإجباري">
                    <div style="text-align:center; margin-bottom:15px;">
                        <span class="tutorial-badge">🎧 درس المكفوفين التعليمي الإلزامي</span>
                        <h2 style="color:var(--cyan); font-size:1.8rem; margin:10px 0;">أهلاً بك يا بطل في درع مصر الرقمي</h2>
                        <p style="color:var(--text-secondary); font-size:1.05rem;">استمع للتعليمات جيداً؛ لا يبدأ المستوى الأول قبل إتقان هذا الدرس واجتياز السؤال التدريبي.</p>
                    </div>

                    <ul class="tutorial-step-list">
                        <li class="tutorial-step-item">
                            <strong>1. خياران فقط:</strong> كل تساؤل في وضع المكفوفين يضم خيارين اثنين فقط بدلاً من ثلاثة لسرعة الاستيعاب ودقة التركيز.
                        </li>
                        <li class="tutorial-step-item">
                            <strong>2. زر التنقل (+):</strong> اضغط زر (+) أو السهم لأعلى أو رفع الصوت للتنقل وسماع الخيار البديل.
                        </li>
                        <li class="tutorial-step-item">
                            <strong>3. زر التأكيد (-):</strong> اضغط زر (-) أو مفتاح الإدخال Enter أو المسافة أو خفض الصوت لتأكيد اختيارك.
                        </li>
                        <li class="tutorial-step-item">
                            <strong>4. الإعادة والإيقاف:</strong> اضغط مفتاح R لإعادة قراءة السؤال والخيارات، ومفتاح P لإيقاف أو استئناف النطق.
                        </li>
                        <li class="tutorial-step-item">
                            <strong>5. قاعدة النجاح 70%:</strong> اللعبة تتكون من 10 مستويات (100 سؤال). كل سؤال صحيح يمنحك 10 نقاط. يجب تحقيق 70% لاجتياز أي مستوى وفتح المستوى التالي، مع الفوز بأوسمة مصر الرقمية الأربعة في المستويات (3، 6، 9، 10).
                        </li>
                    </ul>

                    <div class="practice-box">
                        <div class="practice-title">
                            <span>🎯</span>
                            <span>السؤال التدريبي العملي (بدون نقاط):</span>
                        </div>
                        <div class="question-text" id="practice-question-text" tabindex="0">
                            ما هو المفتاح الأساسي لتأكيد إجابتك في وضع المكفوفين؟
                        </div>

                        <div class="options-grid" id="practice-options-grid">
                            <button class="option-btn focused-blind" id="practice-opt-0" onclick="window.gameApp.handlePracticeAnswer(0)">
                                1. زر ناقص (-) أو مفتاح الإدخال Enter
                            </button>
                            <button class="option-btn" id="practice-opt-1" onclick="window.gameApp.handlePracticeAnswer(1)">
                                2. زر الهروب Escape
                            </button>
                        </div>

                        <div id="practice-feedback-anchor" style="margin-top:15px; font-weight:bold;"></div>
                    </div>

                    <div style="display:flex; justify-content:center; gap:12px; margin-top:20px; flex-wrap:wrap;">
                        <button id="btn-tutorial-repeat" class="btn-main btn-secondary" style="max-width:240px;" onclick="window.gameApp.readTutorialSequence()">
                            🔁 إعادة سماع الدرس
                        </button>
                        <button id="btn-tutorial-finish" class="btn-main" style="max-width:280px; display:none;" onclick="window.gameApp.completeTutorialAndStartGame()">
                            انطلق إلى المستوى الأول 🚀
                        </button>
                    </div>
                </div>
            `;

            this.readTutorialSequence();
        }

        readTutorialSequence() {
            const sequence = [
                "أهلاً بك يا بطل في منظومة درع مصر الرقمي. هذا هو درس وضع المكفوفين التعليمي الإلزامي.",
                "أولاً: في هذا الوضع، يحتوي كل سؤال على خيارين اثنين فقط لتسهيل التركيز وسرعة الاستيعاب.",
                "ثانياً: استخدم زر زائد للتنقل وسماع الخيارات. واستخدم زر ناقص لتأكيد واختيار الإجابة.",
                "ثالثاً: اضغط مفتاح R لإعادة قراءة السؤال والخيارات، واضغط مفتاح P لإيقاف أو استئناف النطق.",
                "رابعاً: اللعبة تتكون من 10 مستويات و100 سؤال. كل إجابة صحيحة تمنحك 10 نقاط. ويشترط تحقيق نسبة 70 بالمائة على الأقل لاجتياز أي مستوى وفتح المستوى التالي، مع الفوز بأوسمة مصر الرقمية الأربعة.",
                "والآن، إليك السؤال التدريبي التجريبي بدون نقاط: ما هو المفتاح الأساسي لتأكيد إجابتك في وضع المكفوفين؟",
                "الخيار الأول: زر ناقص أو مفتاح الإدخال Enter.",
                "الخيار الثاني: زر الهروب Escape.",
                "استخدم زر زائد للتنقل بين الخيارين، وزر ناقص لتأكيد الإجابة الصحيحة."
            ];

            this.voice.speakSequence(sequence);
        }

        handlePracticeAnswer(chosenIdx) {
            const fb = document.getElementById('practice-feedback-anchor');
            const finishBtn = document.getElementById('btn-tutorial-finish');

            if (chosenIdx === 0) {
                // إجابة تدريبية صحيحة
                this.tutorialPracticeAnswered = true;
                this.sound.playCorrect();

                const opt0 = document.getElementById('practice-opt-0');
                if (opt0) opt0.classList.add('correct-feedback');

                if (fb) {
                    fb.innerHTML = `<span style="color:var(--g)">✅ إجابة تدريبية صحيحة وممتازة! أنت الآن تتقن نظام التحكم بالكامل وجاهز لخوض المستوى الأول.</span>`;
                }
                if (finishBtn) finishBtn.style.display = 'inline-block';

                const successVoice = [
                    "إجابة تدريبية صحيحة! أحسنت يا بطل.",
                    "لقد أتقنت نظام التحكم بزري زائد وناقص بالكامل.",
                    "أنت الآن مستعد تماماً لخوض غمار المستوى الأول في درع مصر الرقمي.",
                    "اضغط زر ناقص أو مفتاح الإدخال لبدء المستوى الأول فوراً."
                ];

                this.voice.speakSequence(successVoice, () => {
                    if (finishBtn) finishBtn.focus();
                });

            } else {
                // إجابة تدريبية خاطئة
                this.sound.playWrong();
                const opt1 = document.getElementById('practice-opt-1');
                if (opt1) opt1.classList.add('wrong-feedback');

                if (fb) {
                    fb.innerHTML = `<span style="color:var(--r)">❌ إجابة تدريبية غير صحيحة. تذكر أن زر التأكيد هو زر ناقص (-) أو مفتاح الإدخال Enter. جرب مجدداً!</span>`;
                }

                const wrongVoice = [
                    "إجابة تدريبية غير صحيحة.",
                    "تذكر أن زر التأكيد هو زر ناقص أو مفتاح الإدخال.",
                    "اضغط زر زائد للتبديل إلى الخيار الأول، ثم اضغط زر ناقص لتأكيده."
                ];

                this.voice.speakSequence(wrongVoice);
            }
        }

        completeTutorialAndStartGame() {
            this.hasCompletedBlindTutorial = true;
            this.isInTutorial = false;
            this.saveState();
            // بدء المرحلة الأولى مباشرة
            this.startStage(0);
        }

        // =========================================================================
        // 5. خريطة المراحل العشر (Levels Map View)
        // =========================================================================
        showLevelsMap() {
            this.isInTutorial = false;
            this.voice.stop();
            this.updateHUD();

            const container = document.getElementById('game-view');
            if (!container) return;

            let cardsHtml = '';
            this.stages.forEach((stg, idx) => {
                const isPassed = this.stageHighScores[idx] >= 70;
                const isUnlocked = idx <= this.unlockedStage;
                let statusClass = 'locked';
                let statusIcon = '🔒';
                let statusText = 'مقفل';

                if (isPassed) {
                    statusClass = 'passed';
                    statusIcon = '🏆';
                    statusText = `مجتاز (${this.stageHighScores[idx]}%)`;
                } else if (isUnlocked) {
                    statusClass = 'current';
                    statusIcon = '🔓';
                    statusText = 'متاح للبدء';
                }

                const badgeTag = stg.badgeInfo ? `<span style="color:var(--gold); font-size:0.8rem;">⭐ ${stg.badgeInfo.name}</span>` : '';

                cardsHtml += `
                    <div class="level-card ${statusClass}" role="button" tabindex="${isUnlocked ? '0' : '-1'}" 
                         onclick="${isUnlocked ? `window.gameApp.startStage(${idx})` : ''}"
                         onkeydown="${isUnlocked ? `if(event.key==='Enter'||event.key===' '||event.key==='-') window.gameApp.startStage(${idx})` : ''}"
                         aria-label="المرحلة ${stg.id}: ${stg.title}. الحالة: ${statusText}">
                        <div class="level-card-header">
                            <span class="level-num-badge">المستوى ${stg.id}</span>
                            <span class="level-status-icon">${statusIcon}</span>
                        </div>
                        <div class="level-card-title">${stg.title}</div>
                        <div class="level-card-sub">${stg.subtitle}</div>
                        <div class="level-card-footer">
                            <span>${statusText}</span>
                            ${badgeTag}
                        </div>
                    </div>
                `;
            });

            const allPassed = this.stageHighScores.every(s => s >= 70);
            const certBanner = allPassed ? `
                <div style="text-align:center; margin-bottom:20px; background:rgba(255,215,0,0.12); border:2px solid var(--gold); border-radius:15px; padding:15px;">
                    <h3 style="color:var(--gold); margin-bottom:8px;">🎉 تهانينا يا بطل! أتممت بنجاح كافة مستويات درع مصر الرقمي</h3>
                    <button class="btn-main" style="max-width:300px;" onclick="window.gameApp.showCertModal()">عرض وطباعة الشهادة الرسمية 📜</button>
                </div>
            ` : '';

            container.innerHTML = `
                <div class="levels-map-view">
                    <h2 style="color:var(--cyan); text-align:center; font-size:1.7rem; margin-bottom:6px;">🗺️ خريطة حماية الفضاء الرقمي</h2>
                    <p style="text-align:center; color:var(--text-secondary); margin-bottom:20px;">اختر المستوى المتاح للبدء. لاجتياز أي مستوى يجب تحقيق 70% على الأقل.</p>
                    ${certBanner}
                    <div class="levels-grid">
                        ${cardsHtml}
                    </div>
                </div>
            `;

            if (this.isBlindMode) {
                const mapMsg = [
                    "أنت الآن في خريطة المراحل.",
                    `المستوى المتاح حالياً هو المستوى رقم ${this.unlockedStage + 1}.`,
                    "استخدم زر زائد للتنقل بين المراحل، واضغط زر ناقص لبدء المستوى المتاح."
                ];
                this.voice.speakSequence(mapMsg);
            }
        }

        // =========================================================================
        // 6. بدء مرحلة معينة ومقدمتها
        // =========================================================================
        startStage(idx) {
            // التحقق من شرط إكمال درس المكفوفين الإجباري
            if (this.isBlindMode && !this.hasCompletedBlindTutorial) {
                this.startBlindTutorial(false);
                return;
            }

            if (idx > this.unlockedStage) {
                alert("هذه المرحلة مقفلة! يجب عليك أولاً اجتياز المراحل السابقة بنسبة 70% على الأقل.");
                return;
            }

            this.isInTutorial = false;
            this.currentStageIdx = idx;
            this.currentQuestIdx = 0;
            this.stageScore = 0;
            this.firstTry = true;
            this.updateHUD();

            const stg = this.stages[idx];
            const container = document.getElementById('game-view');
            if (!container) return;

            const badgeHtml = stg.badgeInfo ? `
                <div style="background:rgba(255,215,0,0.1); border:1px solid var(--gold); border-radius:12px; padding:12px; margin-bottom:18px; text-align:center;">
                    <span style="font-size:1.5rem;">${stg.badgeInfo.icon}</span>
                    <strong style="color:var(--gold); margin:0 8px;">جائزة المستوى: ${stg.badgeInfo.name}</strong>
                    <p style="font-size:0.85rem; color:var(--text-secondary); margin-top:4px;">${stg.badgeInfo.desc}</p>
                </div>
            ` : '';

            container.innerHTML = `
                <div class="intro-view">
                    <h2 class="intro-title">${stg.title}</h2>
                    <div class="intro-subtitle">${stg.subtitle}</div>
                    ${badgeHtml}
                    <div class="lesson-box">
                        ${stg.desc}
                    </div>
                    <button id="btn-begin-questions" class="btn-main" onclick="window.gameApp.renderCurrentQuestion()" style="margin-top:20px;">
                        بدء التحديات العشرة 🚀
                    </button>
                    <button class="btn-main btn-secondary" onclick="window.gameApp.showLevelsMap()" style="margin-top:10px;">
                        العودة لخريطة المراحل 🗺️
                    </button>
                </div>
            `;

            if (this.isBlindMode) {
                const plainDesc = stg.desc.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
                const introSeq = [
                    `المرحلة ${stg.id}: ${stg.title}.`,
                    stg.subtitle,
                    `التعليمات التمهيدية: ${plainDesc}`,
                    "اضغط زر ناقص أو مفتاح الإدخال لبدء أسئلة المرحلة."
                ];
                this.voice.speakSequence(introSeq, () => {
                    const btn = document.getElementById('btn-begin-questions');
                    if (btn) btn.focus();
                });
            }
        }

        // =========================================================================
        // 7. خوارزمية الخلط الفعلي (Fisher-Yates) الموثقة
        // =========================================================================
        shuffleOptions(questionObj, isBlind) {
            let choices = [];
            if (isBlind) {
                // وضع المكفوفين: خياران فقط مع مؤشر blind_c المستقل
                choices = questionObj.blind_a.map((text, index) => ({
                    text: text,
                    isCorrect: (index === questionObj.blind_c)
                }));
            } else {
                // وضع المبصرين: 3 خيارات مع مؤشر c الأصلي
                choices = questionObj.a.map((text, index) => ({
                    text: text,
                    isCorrect: (index === questionObj.c)
                }));
            }

            // تطبيق خوارزمية Fisher-Yates
            for (let i = choices.length - 1; i > 0; i--) {
                const j = Math.floor(Math.random() * (i + 1));
                [choices[i], choices[j]] = [choices[j], choices[i]];
            }

            return choices;
        }

        // =========================================================================
        // 8. عرض وإدارة السؤال الحالي
        // =========================================================================
        renderCurrentQuestion() {
            this.isInTutorial = false;
            const stg = this.stages[this.currentStageIdx];
            const q = stg.questions[this.currentQuestIdx];
            this.isQuestionAnswered = false;
            this.blindFocusIdx = 0;

            // خلط الخيارات بناءً على الوضع الحالي
            this.currentShuffledOptions = this.shuffleOptions(q, this.isBlindMode);

            const container = document.getElementById('game-view');
            if (!container) return;

            const diffClass = q.d === 'سهل' ? 'easy' : (q.d === 'متوسط' ? 'med' : 'hard');

            let optionsHtml = '';
            this.currentShuffledOptions.forEach((opt, idx) => {
                optionsHtml += `
                    <button class="option-btn" id="opt-btn-${idx}" 
                            onclick="window.gameApp.handleAnswerChoice(${idx})"
                            aria-label="الخيار ${idx + 1}: ${opt.text}">
                        <span style="opacity:0.7; margin-left:8px;">${idx + 1}.</span> ${opt.text}
                    </button>
                `;
            });

            container.innerHTML = `
                <div id="arena-question-container" style="animation:fadeIn 0.35s ease;">
                    <div class="arena-header">
                        <div>
                            <span style="color:var(--p); font-weight:bold;">المرحلة ${stg.id}: ${stg.title}</span>
                            <span style="margin: 0 8px; color:rgba(255,255,255,0.3);">|</span>
                            <span style="color:var(--text-secondary);">سؤال ${this.currentQuestIdx + 1} من 10</span>
                        </div>
                        <span class="diff-tag ${diffClass}">الصعوبة: ${q.d}</span>
                    </div>

                    <div class="question-text" id="active-question-text" tabindex="0">
                        ${q.q}
                    </div>

                    <div class="options-grid" id="options-box" role="group" aria-label="خيارات الإجابة">
                        ${optionsHtml}
                    </div>

                    <div id="feedback-anchor"></div>
                </div>
            `;

            if (this.isBlindMode) {
                this.updateBlindVisualFocus();
                this.readQuestionSequence();
            } else {
                const qElem = document.getElementById('active-question-text');
                if (qElem) qElem.focus();
            }
        }

        // قراءة السؤال والخيارات بالتسلسل الآمن
        readQuestionSequence() {
            const stg = this.stages[this.currentStageIdx];
            const q = stg.questions[this.currentQuestIdx];

            const seq = [
                `المرحلة ${stg.id}: ${stg.title}.`,
                `السؤال رقم ${this.currentQuestIdx + 1} من 10. مستوى الصعوبة: ${q.d}. ${q.q}`,
                `الخيار الأول: ${this.currentShuffledOptions[0].text}`,
                `الخيار الثاني: ${this.currentShuffledOptions[1].text}`,
                "اضغط زر زائد للتبديل بين الخيارين، واضغط زر ناقص لتأكيد اختيارك، أو زر R لإعادة القراءة."
            ];

            this.voice.speakSequence(seq);
        }

        updateBlindVisualFocus() {
            this.currentShuffledOptions.forEach((_, idx) => {
                const btn = document.getElementById(`opt-btn-${idx}`);
                if (btn) {
                    if (idx === this.blindFocusIdx) {
                        btn.classList.add('focused-blind');
                        btn.focus();
                    } else {
                        btn.classList.remove('focused-blind');
                    }
                }
            });
        }

        // تبديل التركيز بزر (+)
        toggleBlindFocus() {
            if (this.isInTutorial) {
                // تبديل السؤال التدريبي
                this.blindFocusIdx = (this.blindFocusIdx === 0) ? 1 : 0;
                const opt0 = document.getElementById('practice-opt-0');
                const opt1 = document.getElementById('practice-opt-1');
                if (opt0 && opt1) {
                    if (this.blindFocusIdx === 0) {
                        opt0.classList.add('focused-blind');
                        opt1.classList.remove('focused-blind');
                        opt0.focus();
                        this.voice.speakSequence(["الخيار الأول: زر ناقص (-) أو مفتاح الإدخال Enter"]);
                    } else {
                        opt1.classList.add('focused-blind');
                        opt0.classList.remove('focused-blind');
                        opt1.focus();
                        this.voice.speakSequence(["الخيار الثاني: زر الهروب Escape"]);
                    }
                }
                return;
            }

            if (this.isBlindMode && !this.isQuestionAnswered && this.currentShuffledOptions.length === 2) {
                this.blindFocusIdx = (this.blindFocusIdx === 0) ? 1 : 0;
                this.updateBlindVisualFocus();
                const choiceText = this.currentShuffledOptions[this.blindFocusIdx].text;
                const choiceNum = this.blindFocusIdx === 0 ? "الأول" : "الثاني";
                this.voice.speakSequence([`الخيار ${choiceNum}: ${choiceText}`]);
            }
        }

        // تأكيد الاختيار بزر (-)
        confirmBlindFocus() {
            if (this.isInTutorial) {
                if (!this.tutorialPracticeAnswered) {
                    this.handlePracticeAnswer(this.blindFocusIdx);
                } else {
                    this.completeTutorialAndStartGame();
                }
                return;
            }

            if (this.isQuestionAnswered) {
                // إذا تم حل السؤال بالفعل، زر (-) ينقل للسؤال التالي
                this.advanceNextStep();
                return;
            }

            this.handleAnswerChoice(this.blindFocusIdx);
        }

        // =========================================================================
        // 9. معالجة اختيار الإجابة والتحقق منها
        // =========================================================================
        handleAnswerChoice(chosenIdx) {
            if (this.isQuestionAnswered) return;

            const selectedOption = this.currentShuffledOptions[chosenIdx];
            if (!selectedOption) return;

            const selectedBtn = document.getElementById(`opt-btn-${chosenIdx}`);
            const q = this.stages[this.currentStageIdx].questions[this.currentQuestIdx];
            const isCorrect = selectedOption.isCorrect;

            if (isCorrect) {
                this.isQuestionAnswered = true;
                if (this.firstTry) {
                    this.stageScore += 10;
                }

                if (selectedBtn) selectedBtn.classList.add('correct-feedback');
                this.sound.playCorrect();

                this.showExplanationCard(q, true);
            } else {
                this.firstTry = false;
                if (selectedBtn) selectedBtn.classList.add('wrong-feedback');
                this.sound.playWrong();

                const wrongMsg = [
                    "إجابة غير صحيحة.",
                    "فكر مجدداً ثم استخدم زر زائد لاختيار الإجابة السليمة وزر ناقص للتأكيد."
                ];
                if (this.isBlindMode) {
                    this.voice.speakSequence(wrongMsg);
                } else {
                    const fb = document.getElementById('feedback-anchor');
                    if (fb) {
                        fb.innerHTML = `<div style="color:var(--r); font-weight:bold; margin-top:10px; animation:fadeIn 0.2s;">❌ إجابة غير صحيحة! فكر مجدداً في الخيارات المتبقية...</div>`;
                    }
                }
            }
        }

        // =========================================================================
        // 10. عرض كارت الشرح التعليمي بعد الإجابة الصحيحة
        // =========================================================================
        showExplanationCard(q, isPassedQuestion) {
            const fbAnchor = document.getElementById('feedback-anchor');
            if (!fbAnchor) return;

            const isLastQuestion = (this.currentQuestIdx === 9);
            const nextButtonText = isLastQuestion ? "عرض النتيجة النهائية للمرحلة 🏆" : "السؤال التالي ⬅️";

            fbAnchor.innerHTML = `
                <div class="explanation-card" role="region" aria-label="الشرح التعليمي والتوجيه القانوني">
                    <div class="explanation-title">
                        <span>💡</span>
                        <span>الشرح التعليمي المعتمد والتوجيه القانوني:</span>
                    </div>
                    <div class="explanation-body">
                        ${q.exp}
                    </div>
                    <button id="btn-next-step" class="btn-main" onclick="window.gameApp.advanceNextStep()" style="max-width:320px;">
                        ${nextButtonText}
                    </button>
                </div>
            `;

            if (this.isBlindMode) {
                const speechSequence = [
                    "إجابة صحيحة! أحسنت.",
                    `الشرح التعليمي المعتمد: ${q.exp}`,
                    `اضغط زر ناقص أو مفتاح الإدخال للانتقال إلى ${isLastQuestion ? 'النتيجة النهائية للمرحلة' : 'السؤال التالي'}.`
                ];
                this.voice.speakSequence(speechSequence, true, () => {
                    const nextBtn = document.getElementById('btn-next-step');
                    if (nextBtn) nextBtn.focus();
                });
            } else {
                setTimeout(() => {
                    const nextBtn = document.getElementById('btn-next-step');
                    if (nextBtn) nextBtn.focus();
                }, 150);
            }
        }

        // =========================================================================
        // 11. الانتقال للسؤال التالي أو استعراض نتائج المرحلة
        // =========================================================================
        advanceNextStep() {
            this.firstTry = true;
            this.currentQuestIdx++;

            if (this.currentQuestIdx < 10) {
                this.renderCurrentQuestion();
            } else {
                this.showStageResults();
            }
        }

        // =========================================================================
        // 12. حساب نتيجة المرحلة والتحقق من نسبة 70% وتوزيع الأوسمة
        // =========================================================================
        showStageResults() {
            this.voice.stop();
            const stg = this.stages[this.currentStageIdx];
            const percentage = (this.stageScore / 100) * 100;
            const isPassed = percentage >= 70; // شرط اجتياز 70% الصارم

            if (this.stageScore > this.stageHighScores[this.currentStageIdx]) {
                this.stageHighScores[this.currentStageIdx] = this.stageScore;
            }

            let shieldAwardedHtml = '';
            let isNewShieldUnlocked = false;

            if (isPassed) {
                if (this.currentStageIdx + 1 > this.unlockedStage && this.currentStageIdx < 9) {
                    this.unlockedStage = this.currentStageIdx + 1;
                }

                const lvlId = stg.id;
                if (stg.badgeInfo && !this.unlockedShields[lvlId]) {
                    this.unlockedShields[lvlId] = true;
                    isNewShieldUnlocked = true;
                    this.sound.playShieldAward();
                    shieldAwardedHtml = `
                        <div style="background:rgba(255,215,0,0.18); border:2px solid var(--gold); border-radius:16px; padding:18px; margin:20px 0; animation:pulse 2s infinite;">
                            <div style="font-size:3rem;">${stg.badgeInfo.icon}</div>
                            <h3 style="color:var(--gold); margin:8px 0;">🎉 وسام سيبراني وطني جديد!</h3>
                            <h4 style="color:#fff; font-size:1.2rem;">${stg.badgeInfo.name} (${stg.badgeInfo.tier})</h4>
                            <p style="color:var(--text-secondary); font-size:0.95rem; margin-top:6px;">${stg.badgeInfo.desc}</p>
                        </div>
                    `;
                } else {
                    this.sound.playFanfare();
                }
            } else {
                this.sound.playWrong();
            }

            this.saveState();

            const container = document.getElementById('game-view');
            if (!container) return;

            let resultCardHtml = '';
            if (isPassed) {
                resultCardHtml = `
                    <div style="text-align:center; animation:fadeIn 0.5s;">
                        <h2 style="color:var(--g); font-size:2rem; margin-bottom:10px;">🏆 مبارك يا بطل! اجتزت المرحلة بنجاح</h2>
                        <p style="font-size:1.2rem; margin-bottom:15px;">حققت <b>${this.stageScore}</b> من 100 نقطة (نسبة <b>${percentage}%</b>)</p>
                        ${shieldAwardedHtml}
                        <div style="display:flex; gap:12px; justify-content:center; flex-wrap:wrap; margin-top:25px;">
                            ${this.currentStageIdx < 9 ? `
                                <button class="btn-main" style="max-width:280px;" onclick="window.gameApp.startStage(${this.currentStageIdx + 1})">
                                    المرحلة التالية (${this.currentStageIdx + 2}) 🚀
                                </button>
                            ` : `
                                <button class="btn-main" style="max-width:320px;" onclick="window.gameApp.showCertModal()">
                                    عرض وطباعة شهادة التخرج الرسمية 📜
                                </button>
                            `}
                            <button class="btn-main btn-secondary" style="max-width:220px;" onclick="window.gameApp.showLevelsMap()">
                                خريطة المراحل 🗺️
                            </button>
                        </div>
                    </div>
                `;
            } else {
                resultCardHtml = `
                    <div style="text-align:center; animation:fadeIn 0.5s;">
                        <h2 style="color:var(--r); font-size:2rem; margin-bottom:10px;">⚠️ لم تجتز المرحلة هذه المرة</h2>
                        <p style="font-size:1.15rem; margin-bottom:10px;">حققت <b>${this.stageScore}</b> من 100 نقطة (نسبة <b>${percentage}%</b>).</p>
                        <p style="color:var(--text-secondary); margin-bottom:20px;">شرط فتح المستوى التالي هو تحقيق نسبة <b>70%</b> على الأقل. راجع الدروس وحاول مجدداً!</p>
                        <div style="display:flex; gap:12px; justify-content:center; flex-wrap:wrap; margin-top:20px;">
                            <button class="btn-main" style="max-width:260px;" onclick="window.gameApp.startStage(${this.currentStageIdx})">
                                إعادة محاولة المرحلة 🔁
                            </button>
                            <button class="btn-main btn-secondary" style="max-width:220px;" onclick="window.gameApp.showLevelsMap()">
                                خريطة المراحل 🗺️
                            </button>
                        </div>
                    </div>
                `;
            }

            container.innerHTML = resultCardHtml;

            if (this.isBlindMode) {
                const voiceSpeech = isPassed ? [
                    `ألف مبروك! اجتزت المرحلة ${stg.id} بنجاح.`,
                    `حققت ${this.stageScore} نقطة بنسبة ${percentage} بالمائة.`,
                    isNewShieldUnlocked ? `وحصلت على وسام ${stg.badgeInfo.name}.` : '',
                    "اضغط زر ناقص أو مفتاح الإدخال للمتابعة."
                ] : [
                    "للأسف لم تجتز المرحلة هذه المرة.",
                    `حققت ${this.stageScore} نقطة بنسبة ${percentage} بالمائة، بينما المطلوب سبعون بالمائة على الأقل.`,
                    "اضغط زر ناقص أو مفتاح الإدخال لإعادة المحاولة."
                ];
                this.voice.speakSequence(voiceSpeech);
            }
        }

        // =========================================================================
        // 13. نافذة الأوسمة والدروع الأربعة (Shields Modal)
        // =========================================================================
        showShieldsModal() {
            const modal = document.getElementById('shields-modal');
            const grid = document.getElementById('shields-grid-container');
            if (!modal || !grid) return;

            let html = '';
            const milestoneLevels = [3, 6, 9, 10];
            milestoneLevels.forEach(lvlId => {
                const stg = this.stages.find(s => s.id === lvlId);
                if (stg && stg.badgeInfo) {
                    const isUnlocked = Boolean(this.unlockedShields[lvlId]);
                    html += `
                        <div class="shield-card ${isUnlocked ? 'unlocked' : 'locked'}">
                            <div class="shield-icon">${stg.badgeInfo.icon}</div>
                            <div class="shield-title">${stg.badgeInfo.name}</div>
                            <div class="shield-tier">الوسام ${stg.badgeInfo.tier} - مرحلة ${lvlId}</div>
                            <div class="shield-desc">${stg.badgeInfo.desc}</div>
                            <div style="margin-top:10px; font-weight:bold; font-size:0.85rem; color:${isUnlocked ? 'var(--g)' : '#888'};">
                                ${isUnlocked ? '✅ تم الفوز بهذا الوسام' : '🔒 يتطلب اجتياز مرحلة ' + lvlId}
                            </div>
                        </div>
                    `;
                }
            });

            grid.innerHTML = html;
            modal.style.display = 'flex';
        }

        closeShieldsModal() {
            const modal = document.getElementById('shields-modal');
            if (modal) modal.style.display = 'none';
        }

        // =========================================================================
        // 14. نافذة وطباعة الشهادات (عربي RTL وإنجليزي LTR)
        // =========================================================================
        showCertModal(isEnglish = false) {
            const modal = document.getElementById('cert-modal');
            const renderArea = document.getElementById('cert-render-area');
            if (!modal || !renderArea) return;

            const today = new Date().toLocaleDateString(isEnglish ? 'en-US' : 'ar-EG', {
                year: 'numeric',
                month: 'long',
                day: 'numeric'
            });

            this.calculateTotalScore();

            if (isEnglish) {
                renderArea.innerHTML = `
                    <div class="cert-container" dir="ltr" style="font-family:'Segoe UI', sans-serif;">
                        <div class="cert-badge">🛡️ Egyptian Cyber Shield</div>
                        <h2 class="cert-header" style="letter-spacing:1px;">CYBER DEFENSE EXCELLENCE CERTIFICATE</h2>
                        <div class="cert-sub">National Cyber Awareness and Information Security Initiative</div>
                        
                        <div class="cert-name-label">This is officially awarded to the Cyber Champion:</div>
                        <div class="cert-student-name" contenteditable="true" title="Click to edit your name" id="cert-name-field" onblur="window.gameApp.updatePlayerName(this.innerText)">
                            ${this.playerName}
                        </div>

                        <div class="cert-desc">
                            In recognition of successfully completing all 10 defense levels, mastering the national cybersecurity curriculum, and resolving 100 practical challenges in social engineering, network security, and Egyptian cyber law deterrence with a grand total score of:
                            <br><strong style="color:var(--cyan); font-size:1.4rem;">${this.totalScore} / 1000 Points</strong>
                        </div>

                        <div class="cert-meta-row">
                            <div class="cert-meta-item">
                                Date of Issue: <strong>${today}</strong>
                            </div>
                            <div class="cert-meta-item">
                                Status: <strong>Verified Cyber Defender 🛡️</strong>
                            </div>
                        </div>

                        <div class="cert-buttons-row no-print">
                            <button class="btn-main" style="max-width:220px;" onclick="window.print()">Print Certificate 🖨️</button>
                            <button class="btn-main btn-secondary" style="max-width:220px;" onclick="window.gameApp.showCertModal(false)">الشهادة باللغة العربية 🇪🇬</button>
                            <button class="btn-main btn-secondary" style="max-width:140px;" onclick="window.gameApp.closeCertModal()">Close</button>
                        </div>
                    </div>
                `;
            } else {
                renderArea.innerHTML = `
                    <div class="cert-container" dir="rtl">
                        <div class="cert-badge">🛡️ درع مصر الرقمي</div>
                        <h2 class="cert-header">شهادة تفوق وبطولة في الأمن السيبراني</h2>
                        <div class="cert-sub">المبادرة الوطنية للتوعية بأمن المعلومات ومكافحة المخاطر الرقمية</div>
                        
                        <div class="cert-name-label">تشهد منظومة درع مصر الرقمي بأن البطل:</div>
                        <div class="cert-student-name" contenteditable="true" title="انقر لتعديل اسمك" id="cert-name-field" onblur="window.gameApp.updatePlayerName(this.innerText)">
                            ${this.playerName}
                        </div>

                        <div class="cert-desc">
                            قد اجتاز بنجاح واقتدار كافة مستويات الدفاع السيبراني الـ 10، وتجاوز 100 تحدٍ عملي لتعلم حماية البيانات، وكشف الخداع الرقمي، والردع القانوني للابتزاز والتنمر وفق القانون المصري، بمجموع نقاط رسمي قدره:
                            <br><strong style="color:var(--cyan); font-size:1.4rem;">${this.totalScore} من 1000 نقطة</strong>
                        </div>

                        <div class="cert-meta-row">
                            <div class="cert-meta-item">
                                تاريخ الإصدار: <strong>${today}</strong>
                            </div>
                            <div class="cert-meta-item">
                                الاعتماد: <strong>حارس الفضاء الرقمي المعتمد 🛡️</strong>
                            </div>
                        </div>

                        <div class="cert-buttons-row no-print">
                            <button class="btn-main" style="max-width:220px;" onclick="window.print()">طباعة الشهادة 🖨️</button>
                            <button class="btn-main btn-secondary" style="max-width:220px;" onclick="window.gameApp.showCertModal(true)">English Certificate 🌐</button>
                            <button class="btn-main btn-secondary" style="max-width:140px;" onclick="window.gameApp.closeCertModal()">إغلاق</button>
                        </div>
                    </div>
                `;
            }

            modal.style.display = 'flex';
        }

        updatePlayerName(name) {
            if (name && name.trim()) {
                this.playerName = name.trim();
                this.saveState();
            }
        }

        closeCertModal() {
            const modal = document.getElementById('cert-modal');
            if (modal) modal.style.display = 'none';
        }

        // =========================================================================
        // 15. ربط المفاتيح والتحكم بالنفاذية الشاملة (+ و - و R و P)
        // =========================================================================
        bindKeyboardControls() {
            window.addEventListener('keydown', (e) => {
                if (e.target && (e.target.tagName === 'INPUT' || e.target.isContentEditable)) return;

                // 1. مفتاح التنقل (+)
                if (e.key === '+' || e.key === '=' || e.key === 'Add' || e.key === 'ArrowUp' || e.key === 'AudioVolumeUp') {
                    e.preventDefault();
                    this.toggleBlindFocus();
                    return;
                }

                // 2. مفتاح التأكيد (-)
                if (e.key === '-' || e.key === 'Subtract' || e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown' || e.key === 'AudioVolumeDown') {
                    e.preventDefault();
                    this.confirmBlindFocus();
                    return;
                }

                // 3. مفتاح R أو ق: إعادة القراءة
                if (e.key === 'r' || e.key === 'R' || e.key === 'ق') {
                    e.preventDefault();
                    this.repeatCurrentSpeech();
                    return;
                }

                // 4. مفتاح P أو ح: إيقاف مؤقت / استئناف
                if (e.key === 'p' || e.key === 'P' || e.key === 'ح') {
                    e.preventDefault();
                    this.toggleSpeechPause();
                    return;
                }

                // 5. مفتاح M أو ة: تبديل الوضع
                if (e.key === 'm' || e.key === 'M' || e.key === 'ة') {
                    e.preventDefault();
                    this.toggleBlindMode();
                    return;
                }

                // 6. مفتاح S أو س: تشغيل / كتم الصوت
                if (e.key === 's' || e.key === 'S' || e.key === 'س') {
                    e.preventDefault();
                    this.toggleSound();
                    return;
                }
            });
        }
    }

    // تهيئة التطبيق عند اكتمال تحميل الصفحة
    window.addEventListener('DOMContentLoaded', () => {
        window.gameApp = new GameEngine();
    });

})();
