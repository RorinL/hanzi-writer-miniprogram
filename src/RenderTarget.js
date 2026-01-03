import EventEmitter from './EventEmitter';

const eventify = (evt, boundingRect) => {
  const getPoint = () => {
    const x = evt.touches[0].clientX - boundingRect.left;
    const y = evt.touches[0].clientY - boundingRect.top;
    return { x, y };
  };

  return { preventDefault: () => { }, getPoint };
};

// 创建一个防止 crash 的空 ctx（所有方法为 no-op，measureText 返回宽度 0）
const createNoopCtx = () => {
  const base = {};
  const handler = {
    get(target, prop) {
      if (prop === 'measureText') {
        return () => ({ width: 0 });
      }
      if (prop === 'canvas') {
        // 支持访问 canvas 属性（为空对象）
        if (!target.canvas) target.canvas = {};
        return target.canvas;
      }
      // 如果是属性读，返回已存的值或一个空函数
      if (!(prop in target)) {
        target[prop] = () => {};
      }
      return target[prop];
    },
    set(target, prop, value) {
      // 允许外部设置属性（比如 fillStyle = '#fff'）
      target[prop] = value;
      return true;
    },
  };
  return new Proxy(base, handler);
};

class RenderTarget {
  constructor(view) {
    this.view = view;
    this.eventEmitter = new EventEmitter();

    // 先给一个安全的 no-op ctx，避免外部在真实 ctx 准备前 crash
    this.ctx = createNoopCtx();
    this.canvas = null;

    wx.createSelectorQuery()
      .in(view)
      .select('#writer-canvas')
      .fields({ node: true, size: true })
      .exec((res) => {
        const info = res[0];
        const dpr = wx.getSystemInfoSync().pixelRatio;
        this.canvas = info.node;
        this.canvas.width = info.width * dpr;
        this.canvas.height = info.height * dpr;
        // 获取真实 ctx 并替换
        try {
          const realCtx = this.canvas.getContext('2d');
          // 对于已写入的属性（例如 fillStyle）Proxy 已允许设置，
          // 但这里直接替换为真实 ctx
          this.ctx = realCtx;
          // 保持 DPR 缩放一致
          if (this.ctx && typeof this.ctx.scale === 'function') {
            this.ctx.scale(dpr, dpr);
          }
        } catch (e) {
          // 如果 getContext 仍然失败，保持 noop ctx（避免 crash）
          // eslint-disable-next-line no-console
          console.error('RenderTarget: failed to get real canvas context', e);
        }
      });
  }

  addPointerStartListener(callback) {
    this.eventEmitter.addListener('pointerStart', callback);
  }

  addPointerMoveListener(callback) {
    this.eventEmitter.addListener('pointerMove', callback);
  }

  addPointerEndListener(callback) {
    this.eventEmitter.addListener('pointerEnd', callback);
  }

  trigger(eventName, evt) {
    this._getClientBoundingRect().then(rect => {
      this.eventEmitter.trigger(eventName, eventify(evt, rect));
    });
  }

  removeAllListeners() {
    return this.eventEmitter.removeAllListeners();
  }

  getContext() {
    return this.ctx;
  }

  _getClientBoundingRect() {
    return new Promise(resolve => {
      this.view
        .createSelectorQuery()
        .select('#writer-canvas')
        .boundingClientRect(resolve)
        .exec();
    });
  }
}

RenderTarget.init = initData => new RenderTarget(initData);

module.exports = RenderTarget;
