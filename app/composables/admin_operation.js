import constants from "~~/config/constants";
import QuizHandler from "./quiz_operation";

export default class AdminOperations extends QuizHandler {
  constructor(
    session_id,
    handler,
    errorHandler,
    skipConfirmHandler,
    reconnectHandler
  ) {
    const url = useRuntimeConfig().public;

    // Initialize object
    super(
      url.apiSocketUrl + "/admin/arrange/" + session_id,
      session_id,
      handler
    );

    // Initialize custom attribute
    this.apiUrl = url.apiUrl;
    this.errorHandler = errorHandler;
    this.skipHandler = skipConfirmHandler;
    this.reconnectHandler = reconnectHandler;
    this.pingIntervalTime = 45000;
    this.pingInterval = null;
    this.isWaiting = true;
    // How many times in a row the server has said that another tab holds the quiz.
    this.refusals = 0;

    this.startPing();
  }

  continueAdmin() {
    this.continue(this);
  }

  connectAdmin() {
    this.connect(this);
  }

  // Method to start pinging through WebSocket
  startPing() {
    if (!this.pingInterval) {
      this.pingInterval = setInterval(() => {
        this.pingServer();
      }, this.pingIntervalTime);
    }
  }

  pingServer() {
    if (this.socket.readyState === WebSocket.OPEN) {
      this.socket.send(
        JSON.stringify({ event: constants.EventPing, user: this.username })
      );
    }
  }

  stopPing() {
    if (this.pingInterval) {
      clearInterval(this.pingInterval);
      this.pingInterval = null;
    }
  }

  quizStartRequest() {
    this.sendMessage(this.currentComponent, constants.StartQuiz);
  }

  requestSkip(force = false) {
    this.sendMessage(
      this.currentComponent,
      force ? constants.AskForceSkip : constants.AskSkip
    );
  }

  requestSkipTimer() {
    this.sendMessage(this.currentComponent, constants.SkipTimer);
  }

  handleConnectionProblem() {
    if (!this.refusals) this.errorHandler("problem in connecting with server");
    if (this.disposed || this.reconnectTimer) return;
    this.reconnectAttempts = (this.reconnectAttempts || 0) + 1;
    // Another tab holds the quiz: ask again at a steady pace, to take over when it closes.
    const delay = this.refusals
      ? 3000
      : Math.min(2000 * Math.pow(1.5, this.reconnectAttempts - 1), 30000);
    this.reconnectTimer = setTimeout(async () => {
      this.reconnectTimer = null;
      try {
        if (this.reconnectHandler && !(await this.reconnectHandler())) return;
        if (this.disposed) return;
        this.connect();
        this.startPing();
      } catch {
        this.handleConnectionProblem();
      }
    }, delay);
  }

  // Go now instead of waiting for the next try.
  retryNow() {
    if (this.disposed || !this.reconnectTimer) return;
    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
    this.connect();
    this.startPing();
  }

  async handler(message) {
    if (message.data === constants.HostElsewhere) {
      // A reload is refused once by the page it replaces, which takes a second to let go.
      this.refusals += 1;
      if (this.refusals > 1) this.componentHandler(message);
      return;
    }
    this.refusals = 0;
    if (this.currentEvent == constants.NextQuestionAsk) {
      this.sendMessage(this.currentComponent, this.currentEvent);
    } else if (this.currentEvent == constants.AskSkip) {
      this.skipHandler(message);
    } else if (this.currentEvent === constants.Counter && this.isWaiting) {
      this.isWaiting = false;
    }
    super.handler(message);
  }

  requestTerminateQuiz() {
    this.close(1000);
  }

  onClose(event) {
    console.log("stoping ping of admin");
    this.stopPing();
    super.onClose(event);
    setSocketObject(null);
    if (!this.disposed) this.handleConnectionProblem();
  }

  requestPauseQuiz(isPause) {
    this.sendMessage(this.currentComponent, constants.PauseQuiz, isPause);
  }
}
