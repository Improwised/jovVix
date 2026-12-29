import constants from "~~/config/constants";
import { useSessionStore } from "~~/store/session";

export default class QuizHandler {
  constructor(socket_url, identifier, componentHandler, others) {
    if (!(socket_url && identifier && componentHandler)) {
      throw Error("all demanded parameters are necessary");
    }

    if (typeof componentHandler !== "function") {
      throw Error("component handler must be a function");
    }

    // general attributes
    this.others = others;
    this.identifier = identifier;
    this.componentHandler = componentHandler;

    // states and log
    this.currentComponent = null;
    this.currentEvent = null;
    this.log = [];
    this.isOpen = false;

    // handle question
    this.currentQuestion = null;
    this.currentQuestionGetTime = null;

    // custom attributes
    this.socket = null;
    this.socket_url = socket_url;
  }

  // connect and set websocket
  connect() {
    if (this.disposed) return;
    if (this.socket) {
      this.socket.onclose = null;
      this.socket.onerror = null;
      this.socket.onmessage = null;
      this.socket.close(1000);
    }
    this.isOpen = false;
    this.socket = new WebSocket(this.socket_url);
    this.socket.onopen = (event) => this.onOpen(event);
    this.socket.onerror = (event) => this.onError(event);
    this.socket.onclose = (event) => this.onClose(event);
    this.socket.onmessage = (event) => this.onMessage(event);
    this.close = (code) => this.socket.close(code);
    setSocketObject(this.socket);
  }

  continue() {
    this.socket = socketObject;
    this.socket.onopen = (event) => this.onOpen(event);
    this.socket.onerror = (event) => this.onError(event);
    this.socket.onclose = (event) => this.onClose(event);
    this.socket.onmessage = (event) => this.onMessage(event);
    this.close = (code) => this.socket.close(code);
  }

  // handle open event
  onOpen(event) {
    this.isOpen = true;
    this.reconnectAttempts = 0;
    this.log.push({
      state: "Init",
      message: event,
      time: new Date().toLocaleString(),
    });
  }

  // destructure up-coming messages
  destructureMessage(e) {
    try {
      const obj = JSON.parse(e.data);
      obj["event"] = obj.data.event;
      delete obj.data["event"];
      obj["action"] = obj.data.data.action;
      delete obj.data.data["action"];
      obj["component"] = obj.data.data.component;
      delete obj.data.data["component"];
      obj["data"] = obj.data.data.data;
      return obj;
    } catch (err) {
      this.onError(err);
    }
  }

  // onmessage handler ans setup self object
  onMessage(event) {
    const message = this.destructureMessage(event);
    if (message.event == "pong") {
      console.log("pong received");
    } else if (message.event == constants.Participants) {
      // The lobby roster is extra information: it must not change which screen
      // or event the handler thinks it is on.
      this.componentHandler(message);
    } else if (
      this.currentEvent == constants.GetQuestion &&
      message.event == constants.AdminDisconnected
    ) {
      this.componentHandler(message);
    } else {
      this.currentComponent = message.component;
      this.currentEvent = message.event;
      this.log.push({
        state: "Receive",
        message,
        time: new Date().toLocaleString(),
      });
      this.handler(message, event);
    }
  }

  // pre-process message if needed and assign to outside function
  async handler(message) {
    if (
      this.currentComponent == constants.Question &&
      this.currentEvent == constants.GetQuestion
    ) {
      this.currentQuestion = message.data.id;
      // Count from when the question opened, not from when this page heard of it: a reload or a
      // second tab joins the same clock. Both times are the server's, so a wrong clock on this
      // device does not matter.
      const running =
        new Date(message.data.server_time) - new Date(message.data.start_time);
      this.currentQuestionGetTime = new Date(
        Date.now() - Math.max(0, running || 0)
      );
    } else if (this.currentComponent == constants.Question) {
      // In-question events (e.g. another player's answer-submitted broadcast that
      // the host receives in a public quiz) must not clobber the host's response
      // timer — otherwise the next submit sends response_time=0 and the API's
      // `required` validator rejects it with "responsetime fields are invalid".
    } else if (
      this.currentComponent == constants.Score &&
      this.currentEvent == constants.ShowScore
    ) {
      const options = message.data.options;
      const answers = message.data.answers;

      const new_options = {};

      for (const key in options) {
        const element = options[key];
        let isAnswer = false;
        for (let answerIndex = 0; answerIndex < answers.length; answerIndex++) {
          if (answers[answerIndex] === parseInt(key)) {
            isAnswer = true;
            break;
          }
        }

        new_options[key] = { value: element, isAnswer };
      }
      delete message.data.answers;
      message.data.options = new_options;
    } else {
      this.currentQuestionGetTime = null;
    }
    if (message.event == constants.TerminateQuiz) {
      await this.handleTerminate();
    }
    this.componentHandler(message);
  }

  getAnswerResponseTime() {
    if (this.currentQuestionGetTime != null) {
      return new Date() - this.currentQuestionGetTime;
    }
  }

  // send message through socket
  sendMessage(
    component = this.currentComponent,
    event = this.currentEvent,
    data = ""
  ) {
    if (this.socket.readyState == WebSocket.CLOSED) {
      this.handleConnectionProblem(this);
    }
    const message = {
      component: component,
      event: event,
      data: data,
    };
    try {
      this.socket.send(JSON.stringify(message));
    } catch (err) {
      console.error(err);
    } finally {
      this.log.push({
        state: "Sent",
        message,
        time: new Date().toLocaleString(),
      });
    }
  }

  // print full communication if needed
  printLog() {
    this.log.forEach((message) => {
      if (message.state == "Sent") {
        console.warn(message);
      } else if (message.state == "Receive") {
        console.warn(message);
      } else if (message.state == "Init") {
        console.warn(message);
      } else {
        console.error(message);
      }
    });
  }

  // handle error and re-connecting
  onError(event) {
    if (!this.disposed) this.handleConnectionProblem();
    this.log.push({
      state: "err",
      message: event,
      time: new Date().toLocaleString(),
    });
  }

  // handle reconnecting problem - this function needs to override by the child
  handleConnectionProblem() {
    // overridden in AdminOperations and UserOperation
  }

  // handle close event
  onClose(event) {
    this.log.push({
      state: "Init",
      message: event,
      time: new Date().toLocaleString(),
    });
    this.printLog();
  }

  dispose() {
    this.disposed = true;
    this.stopPing?.();
    clearTimeout(this.reconnectTimer);
    if (this.socket) {
      this.socket.onclose = null;
      this.socket.onerror = null;
      this.socket.onmessage = null;
      this.socket.close(1000);
    }
  }

  async handleTerminate() {
    // The server manages session termination and notifies connected clients.
    // Players identify their socket by invitation code, not by session UUID.
    const sessionStore = useSessionStore();
    sessionStore.removeActiveSession(this.identifier);
  }
}
