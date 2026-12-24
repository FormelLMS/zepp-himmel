import { BaseSideService } from '@zeppos/zml/base-side'
import { handle } from './service'

AppSideService(
  BaseSideService({
    onInit() {},
    onRequest(req, res) {
      handle(req, settings.settingsStorage, fetch).then(
        (data) => data !== undefined && res(null, data),
        (e) => res(null, { error: String((e && e.message) || e) })
      )
    },
    onRun() {},
    onDestroy() {}
  })
)
