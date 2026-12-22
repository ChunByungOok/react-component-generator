/** 사용자에게 그대로 보여도 안전한 메시지를 담은 에러. 이 클래스가 아닌 에러 메시지는 응답에 싣지 않는다. */
export class PublicError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PublicError';
  }
}
