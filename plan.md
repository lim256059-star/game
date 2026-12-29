# 双人在线“大鱼吃小鱼” APP v1 实施计划

> 状态：服务端实现阶段已完成（2026-12-28）；Flutter 客户端脚手架已创建，业务页面待开发。

## 1. 测试先行总原则

1. 先把 `spec.md` 中每一条验收标准转换为可执行测试函数，再写实现。
2. 每个测试函数名必须能追溯到需求编号，例如 `REQ04_roomJoin_thirdPlayer_returnsRoomFull`。
3. 每条测试必须标注类型：`Unit`、`Integration` 或 `E2E`。
4. 每条 `应发生` 与 `绝对不能发生` 都要有对应断言；不允许只测快乐路径。
5. 游戏逻辑测试必须确定性：相同初始状态 + 相同输入序列 + 相同随机种子 = 完全相同的状态、事件和快照。
6. 网络层必须模拟 `100ms` 延迟和丢包，并验证最终状态收敛与无重复效果。
7. E2E 必须使用两个客户端连接同一房间，并验证双方看到一致的状态。
8. 未通过对应门禁，不得进入下一阶段。

## 2. 需求到测试映射

### REQ-01 APP 平台与屏幕方向

| 测试名 | 类型 | 断言 |
|---|---|---|
| `REQ01_appLaunchesOnIosAndAndroid` | E2E | iOS/Android 均可启动 |
| `REQ01_appStaysLandscape` | E2E | 运行中不因旋转重建布局 |
| `REQ01_safeAreaControlsVisible` | E2E | 安全区内控件可点击 |

### REQ-02 单仓工程结构

| 测试名 | 类型 | 断言 |
|---|---|---|
| `REQ02_clientAndServerBuildIndependently` | Integration | 客户端与服务端可独立安装、构建、测试 |
| `REQ02_clientDoesNotTrustLocalAuthority` | Unit/Integration | 客户端不引用本地权威状态 |

### REQ-03 房间创建与房间码加入

| 测试名 | 类型 | 断言 |
|---|---|---|
| `REQ03_generateRoomCode_isSixUnambiguousChars` | Unit | 房间码为 6 位、无易混淆字符 |
| `REQ03_createRoom_returnsHostTokenAndWaitingState` | Unit/Integration | 创建成功返回房主、令牌和等待态 |
| `REQ03_joinRoom_validCode_addsGuest` | Integration | 正确房间码加入成功 |
| `REQ03_joinRoom_invalidCode_returnsRoomNotFound` | Integration | 不存在/过期房间码返回 `ROOM_NOT_FOUND` |
| `REQ03_createRoom_doesNotPersistRoom` | Integration | 房间不写入磁盘或账号系统 |
| `REQ03_clientCannotForgeRoomCode` | Integration | 非法/伪造房间码不能进入房间 |

### REQ-04 同一房间最多 2 名玩家

| 测试名 | 类型 | 断言 |
|---|---|---|
| `REQ04_roomJoin_thirdPlayer_returnsRoomFull` | Integration | 第 3 人加入返回 `ROOM_FULL` |
| `REQ04_roomState_playerCountNeverExceedsTwo` | Unit/Integration | 玩家数始终 <= 2 |
| `REQ04_fullRoom_joinDoesNotMutateState` | Integration | 满员加入不改变房间状态 |
| `REQ04_thirdParty_cannotReceiveSnapshotOrInput` | Integration/E2E | 第三人无法获快照或有效输入 |

### REQ-05 房主手动开始

| 测试名 | 类型 | 断言 |
|---|---|---|
| `REQ05_startGame_hostWithTwoPlayers_transitionsPlaying` | Integration | 两人到齐后房主开始成功 |
| `REQ05_startGame_hostWithOnePlayer_returnsNotEnoughPlayers` | Integration | 人数不足返回 `NOT_ENOUGH_PLAYERS` |
| `REQ05_startGame_guest_returnsNotHost` | Integration | 客人开始返回 `NOT_HOST` |
| `REQ05_clientCannotSetPhaseToPlaying` | Integration | 客户端不能自行把 `phase` 改为 `playing` |

### REQ-06 固定矩形竞技场与边界

| 测试名 | 类型 | 断言 |
|---|---|---|
| `REQ06_positionAlwaysWithinBounds` | Unit | 坐标始终 `0 <= x/y <= 1000` |
| `REQ06_outOfBoundsMovementIsClampedOrBounced` | Unit | 越界移动被裁剪或反弹 |
| `REQ06_fishSpawnInsideBounds` | Unit | 小鱼只在边界内生成 |
| `REQ06_itemSpawnInsideBounds` | Unit | 道具只在边界内生成 |
| `REQ06_clientReportedOutOfBoundsPositionIgnored` | Integration | 客户端越界坐标不进入状态 |

### REQ-07 虚拟摇杆控制与输入格式

| 测试名 | 类型 | 断言 |
|---|---|---|
| `REQ07_inputVectorClampedToUnitCircle` | Unit | 输入向量长度超 1 时裁剪 |
| `REQ07_invalidInputRejected` | Integration | 非法字段/数值返回 `INVALID_INPUT` |
| `REQ07_inputUpdatesVelocityImmediately` | Unit | 方向变化立即转向，无惯性 |
| `REQ07_boostIsSeparateMessage` | Integration | 加速为独立按下事件 |
| `REQ07_inputAt20HzAccepted` | Integration | 20Hz 输入被正常处理 |

### REQ-08 服务端权威模拟

| 测试名 | 类型 | 断言 |
|---|---|---|
| `REQ08_serverIgnoresClientPositionFields` | Unit/Integration | `x/y` 不影响状态 |
| `REQ08_serverIgnoresClientSizeFields` | Unit/Integration | `size` 不影响状态 |
| `REQ08_serverIgnoresClientScoreFields` | Unit/Integration | `score/fishEaten/cooldown` 不影响状态 |
| `REQ08_deterministicTick_sameInputSameState` | Unit | 相同输入序列得到相同状态 |
| `REQ08_clientTamperingDoesNotChangeServerState` | Integration/E2E | 篡改尝试不生效 |

### REQ-09 小鱼生成、移动与成长

| 测试名 | 类型 | 断言 |
|---|---|---|
| `REQ09_initialFishCountIs15` | Unit | 开局小鱼数量为 15 |
| `REQ09_fishSpawnEvery2Seconds` | Unit/Integration | 每 2 秒最多新增 1 条 |
| `REQ09_fishCountNeverExceeds15` | Unit | 场上数量 <= 15 |
| `REQ09_eatFishIncreasesSizeBy0_1` | Unit | 吃鱼后 `size +0.1` |
| `REQ09_fishEatenIncrements` | Unit | `fishEaten +1` |
| `REQ09_fishRandomSpeedBouncesAtBoundary` | Unit | 小鱼随机慢速并边界反弹 |
| `REQ09_clientCannotSpawnOrResizeFish` | Integration | 客户端无法生成小鱼或改体型 |

### REQ-10 玩家互吃判定

| 测试名 | 类型 | 断言 |
|---|---|---|
| `REQ10_largerPlayerEatsSmallerOnCollision` | Unit | 严格更大时吞食并结束 |
| `REQ10_equalSizeDoesNotEat` | Unit | 同体型不吞食 |
| `REQ10_smallerDoesNotEat` | Unit | 更小一方不吞食 |
| `REQ10_clientCannotDeclareEat` | Integration | 客户端不能自行宣布吞食 |

### REQ-11 胜负、限时与平局

| 测试名 | 类型 | 断言 |
|---|---|---|
| `REQ11_eatenImmediatelyEndsGame` | Unit/Integration | 被吃后立即结束 |
| `REQ11_timeoutComparesSize` | Unit | 超时按体型判定胜负 |
| `REQ11_equalSizeTimeoutIsDraw` | Unit | 同体型超时为平局 |
| `REQ11_noInputOrMutationAfterEnd` | Integration | 结束后不继续模拟 |

### REQ-12 加速技能

| 测试名 | 类型 | 断言 |
|---|---|---|
| `REQ12_boostCooldownIs5Seconds` | Unit | 冷却 5 秒 |
| `REQ12_boostDurationIs1Second` | Unit | 持续 1 秒 |
| `REQ12_boostSpeedMultiplierIs1_6` | Unit | 速度倍率 1.6 |
| `REQ12_boostRejectedOnCooldown` | Unit/Integration | 冷却中返回 `BOOST_ON_COOLDOWN` |
| `REQ12_boostCooldownNotNegative` | Unit | 冷却不出现负值 |
| `REQ12_clientCannotModifyBoost` | Integration | 客户端不能改冷却或速度 |

### REQ-13 冷却道具

| 测试名 | 类型 | 断言 |
|---|---|---|
| `REQ13_itemSpawnEvery15Seconds` | Unit/Integration | 每 15 秒最多生成 1 个 |
| `REQ13_itemCountNeverExceedsTwo` | Unit | 道具数量 <= 2 |
| `REQ13_pickupReducesCooldownBy2SecondsMin0` | Unit | 拾取减少 2 秒，最低 0 |
| `REQ13_itemRemovedAfterPickup` | Unit/Integration | 拾取后道具消失 |
| `REQ13_clientCannotClaimItem` | Integration | 客户端不能自行领取道具 |

### REQ-14 状态同步与客户端渲染

| 测试名 | 类型 | 断言 |
|---|---|---|
| `REQ14_snapshotContainsRequiredFields` | Unit/Integration | 快照包含 tick、时间、阶段、玩家、鱼、道具、剩余时间 |
| `REQ14_snapshotApproximately20Hz` | Integration | 对局中约 20Hz 收到快照 |
| `REQ14_clientOnlyInterpolatesSnapshots` | E2E | 客户端只插值，不覆盖权威字段 |
| `REQ14_fullSnapshotOnReconnect` | Integration | 重连后先收到全量快照 |

### REQ-15 断线暂停与 15 秒重连

| 测试名 | 类型 | 断言 |
|---|---|---|
| `REQ15_disconnectPausesSimulation` | Unit/Integration | 断线后冻结模拟与计时 |
| `REQ15_reconnectWithin15SecondsResumes` | Integration | 15 秒内有效令牌重连成功 |
| `REQ15_reconnectReceivesFullSnapshot` | Integration | 重连后全量快照 |
| `REQ15_invalidTokenRejected` | Integration | 无效/过期令牌返回 `INVALID_TOKEN` |
| `REQ15_opponentWinsAfter15Seconds` | Integration | 超时存活方获胜 |
| `REQ15_bothDisconnectedNoResultAndDestroy` | Integration | 双方断线无结果并销毁 |
| `REQ15_tokenNotPersistedToDisk` | Manual/E2E | 令牌只在内存中 |

### REQ-16 等待房间超时与释放

| 测试名 | 类型 | 断言 |
|---|---|---|
| `REQ16_emptyRoomDestroyedAfter120Seconds` | Integration | 2 分钟未满员自动销毁 |
| `REQ16_hostLeaveDuringWaitingDestroysRoom` | Integration | 等待阶段房主离开立即销毁 |
| `REQ16_destroyedRoomCodeNotFound` | Integration | 销毁后房间码失效 |
| `REQ16_noSnapshotAfterDestroy` | Integration | 销毁后无后续快照 |

### REQ-17 多实例部署与房间路由

| 测试名 | 类型 | 断言 |
|---|---|---|
| `REQ17_redisRouteCreatedOnRoomCreate` | Integration | 创建后 Redis 存在路由 |
| `REQ17_redisRouteDeletedOnRoomEnd` | Integration | 结束/销毁后路由删除 |
| `REQ17_sameRoomRoutedToSameInstance` | Integration | 加入/重连路由到同一实例 |
| `REQ17_redisUnavailableReturnsServiceUnavailable` | Integration | Redis 不可用返回 `SERVICE_UNAVAILABLE` |
| `REQ17_roomStateNotStoredInRedis` | Integration | Redis 不保存完整房间状态 |
| `REQ17_twoClientsAcrossGatewayConsistent` | E2E | 网关下双客户端状态一致 |

### REQ-18 非法消息与异常处理

| 测试名 | 类型 | 断言 |
|---|---|---|
| `REQ18_invalidJsonReturnsError` | Integration | 非法 JSON 返回 `INVALID_MESSAGE` |
| `REQ18_unknownTypeReturnsError` | Integration | 未知类型返回 `UNKNOWN_TYPE` |
| `REQ18_notInRoomReturnsError` | Integration | 未入房发送输入返回 `NOT_IN_ROOM` |
| `REQ18_notHostReturnsError` | Integration | 非房主开始返回 `NOT_HOST` |
| `REQ18_invalidInputNoStateMutation` | Integration | 非法输入不改变状态 |
| `REQ18_illegalMessageDoesNotCrashServer` | Integration | 服务端不崩溃 |
| `REQ18_rateLimitDoesNotAffectOtherRooms` | Integration | 限流不影响其他房间 |

### REQ-19 房间结束后的资源释放与无内存泄漏

| 测试名 | 类型 | 断言 |
|---|---|---|
| `REQ19_roomDestroyCancelsAllTimers` | Integration | tick、限时、刷鱼、刷道具、重连定时器取消 |
| `REQ19_activeRoomsZeroAfterEnd` | Integration | 活跃房间数归零 |
| `REQ19_noBroadcastAfterDestroy` | Integration | 销毁后无广播 |
| `REQ19_repeatedCreateDestroyNoLeak` | Integration/Soak | 1000 次后定时器、房间、绑定回到基线 |
| `REQ19_memoryStableUnderSoak` | Soak | 堆内存无持续增长 |

### REQ-20 隐私与不持久化

| 测试名 | 类型 | 断言 |
|---|---|---|
| `REQ20_noAccountPersistence` | Integration/Manual | 无账号可恢复 |
| `REQ20_noPersonalDataInRedis` | Integration | Redis 无个人数据 |
| `REQ20_tokenOnlyInMemory` | Manual/E2E | 令牌不写磁盘 |
| `REQ20_noPersonalDataInLogs` | Integration | 日志无个人身份信息 |

### REQ-21 APP 生命周期与后台行为

| 测试名 | 类型 | 断言 |
|---|---|---|
| `REQ21_appBackgroundDisconnects` | E2E | 切后台视为断线 |
| `REQ21_foregroundReconnectRestoresSnapshot` | E2E | 回前台重连并恢复快照 |
| `REQ21_noInputInBackground` | E2E | 后台不发送输入 |
| `REQ21_noRotationInBackground` | E2E | 横屏不被系统旋转破坏 |

## 3. 确定性测试方案

- 服务端模拟器必须接受：
  - `initialState`
  - `inputSequence`
  - `randomSeed`
  - `fixedDeltaMs`
  - `maxTicks`
- 禁止测试中使用真实 `Date.now()`、`Math.random()` 或未注入的定时器。
- 使用固定随机种子生成小鱼、道具和初始位置。
- 每个 tick 断言：
  - 玩家坐标、速度、体型、吃鱼数、冷却；
  - 小鱼数量与 ID；
  - 道具数量与 ID；
  - `remainingMs`；
  - 发出的事件列表。
- 增加回放测试：记录输入序列，重新运行，比较最终状态哈希。
- 增加快照一致性测试：同一 tick 的 `room_state` JSON 必须字节级一致。

## 4. 网络抖动与延迟测试

- 使用可编程代理或 `toxiproxy` 类工具，在客户端与服务端之间注入：
  - `100ms` 单向/往返延迟；
  - 丢包率（建议 1%、5%、10%）；
  - 偶发连接断开与重连。
- 必测场景：
  - 创建/加入房间；
  - 20Hz 输入流；
  - 快照接收与插值；
  - 断线后 15 秒重连；
  - 双方断线；
  - 重连期间双方状态最终一致。
- 断言：
  - 不因延迟产生重复吃鱼；
  - 不因丢包导致服务端状态分叉；
  - 重连后客户端状态与服务端最新快照一致；
  - 延迟下仍满足房间超时与重连窗口的语义。

## 5. E2E 双客户端状态一致性

- 启动两个客户端实例（模拟器/真机或两个集成测试客户端）连接同一房间。
- 房主创建房间，客人输入房间码加入，房主开始。
- 在对局过程中，每 500ms 采集双方可见状态或服务端广播快照。
- 对比字段：
  - `phase`
  - 两名玩家 `x/y/size/fishEaten/boost`
  - 小鱼 ID 与坐标
  - 道具 ID 与坐标
  - `remainingMs`（允许 1 tick 误差）
- 断言：
  - 双方最终胜负一致；
  - 双方收到的 `game_ended` 一致；
  - 任一客户端的本地修改不会改变另一方或服务端状态。
- 网络 E2E 额外注入 100ms 延迟和丢包，重复上述对比。

## 6. 实现顺序

### Phase 0：测试映射与脚手架

- 建立 monorepo 目录。
- 建立服务端与客户端测试目录。
- 将本计划中的测试名写成失败测试或待实现测试占位。
- 配置 lint、typecheck、coverage。

### Phase 1：服务端纯游戏逻辑

- 实现确定性 tick、玩家移动、边界、小鱼生成/移动/反弹、吃鱼、成长、互吃、加速、道具、限时、胜负。
- 完成所有 `Unit` 测试。

### Phase 2：房间与协议

- 实现房间创建、加入、容量、房主开始、等待超时、快照广播、错误码。
- 完成 `Integration` 房间与协议测试。

### Phase 3：断线、重连与多实例

- 实现心跳、断线暂停、15 秒重连、双方断线、全量快照。
- 实现 Redis 路由、粘性路由、路由清理、Redis 故障处理。
- 完成对应 `Integration` 测试。

### Phase 4：Flutter 客户端

- 实现 APP 横屏、虚拟摇杆、20Hz 输入、快照接收与插值渲染、加速按钮、后台断线处理。
- 完成客户端单元/组件测试。

### Phase 5：E2E 与网络弹性

- 实现双客户端 E2E。
- 注入 100ms 延迟与丢包。
- 验证双方状态一致。

### Phase 6：资源释放与 Soak

- 实现并验证房间销毁、定时器清理、路由清理。
- 运行 1000 次创建/销毁 soak。
- 检查内存稳定性。

## 7. 交付门禁

### Gate 0：测试映射完成

- `spec.md` 每条验收标准都有对应测试名。
- 每个测试标注 `Unit/Integration/E2E`。
- 无未映射的 `应发生/绝对不能发生`。

### Gate 1：服务端单元测试通过

- 所有游戏逻辑 `Unit` 测试通过。
- 确定性回放测试通过。
- 覆盖率建议：服务端核心逻辑 >= 90%。

### Gate 2：协议与房间集成测试通过

- 房间生命周期、容量、开始、超时、错误码测试通过。
- 非法消息不改变状态且不崩溃。
- 覆盖率建议：服务端整体 >= 80%。

### Gate 3：断线与多实例测试通过

- 15 秒重连、双方断线、路由、Redis 清理测试通过。
- Redis 故障返回明确错误。

### Gate 4：E2E 与网络弹性通过

- 双客户端同一房间状态一致。
- 100ms 延迟 + 丢包场景通过。
- 后台/前台重连通过。

### Gate 5：发布前人工验收

- `spec.md` 第 8 节人工验收清单全部勾选。
- Soak 测试无内存泄漏。
- 无个人数据持久化。

## 8. 完成定义

满足以下条件才视为 v1 完成：

- 所有 `Unit`、`Integration`、`E2E` 测试通过。
- 确定性回放测试通过。
- 100ms 延迟 + 丢包测试通过。
- 双客户端状态一致性测试通过。
- 1000 次创建/销毁 soak 通过，活跃房间、定时器、连接绑定回到基线。
- `spec.md` 第 8 节人工验收清单全部通过。
- lint 与 typecheck 无错误。
- 无账号、无个人信息、无持久化战绩。
- 房间结束后资源释放，无常驻内存。

## 9. 环境、依赖与工具

### 9.1 已确认环境

- Node.js：`v26.15.1`
- npm：`11.21.3`
- Redis：已安装于 `C:\Program Files\Redis`，`redis-server.exe` / `redis-cli.exe` 可用，Windows 服务 `Redis` 可运行。
- Docker：当前环境未安装/不可用，不作为 v1 前置依赖。
- Flutter/Dart：当前环境未安装，客户端开发前需要安装。

### 9.2 依赖服务

- Redis：本地开发使用 `127.0.0.1:6379`；生产按部署环境配置。
- 多实例本地验证：使用多个 Node 进程 + 同一 Redis，不依赖 Docker。
- 网关/负载均衡：多实例阶段需要，本地可用简单反向代理模拟。

### 9.3 测试账号与数据

- 无账号系统，因此无测试账号。
- 测试数据使用服务端生成的房间码与临时会话令牌。
- Redis 开发环境默认无密码；生产必须配置密码与网络隔离。

### 9.4 推荐工具与理由（已按推荐方案确认）

- 服务端测试：Vitest 或 Jest。
  - 理由：都支持 TypeScript、快速启动、watch 模式和覆盖率；Vitest 与 Vite/ESM 生态更顺滑，Jest 生态更成熟。当前先用 Vitest，若团队已有 Jest 基础也可选 Jest。
- 覆盖率工具：`@vitest/coverage-v8` 或 Istanbul。
  - 理由：可生成行/分支/函数覆盖率，便于门禁设置阈值；V8 覆盖率速度快，Istanbul 兼容性更广。
- WebSocket 测试客户端：`ws`。
  - 理由：与服务端使用同一库，能直接模拟真实客户端连接、消息收发、断线和重连，避免额外协议适配层。
- Redis 客户端：`ioredis` 或 `redis`。
  - 理由：支持连接池、重连、命令封装和测试模拟；`ioredis` API 成熟，官方 `redis` 与新版 Redis 特性同步更好。
- 网络代理：`toxiproxy` 或自建 WebSocket 代理。
  - 理由：需要精确注入 100ms 延迟、丢包和断连；`toxiproxy` 可复现网络条件，自建代理则可与测试进程同生命周期、更易调试。
- 客户端测试：Flutter `flutter test`、`integration_test`。
  - 理由：`flutter test` 适合组件和状态逻辑，`integration_test` 适合真实设备/模拟器上的 APP 行为；两者与 Flutter 官方工具链一致。
- E2E 设备：Android 模拟器 + iOS 模拟器/真机。
  - 理由：覆盖双端平台差异、安全区、横屏和网络切换；iOS 真机可验证后台/锁屏等模拟器不稳定场景。
- 内存与 soak：Node heap snapshot、自定义指标导出。
  - 理由：可直接观察房间、定时器、连接绑定数量和堆内存趋势；比外部监控更适合定位泄漏。

## 10. 待确认事项（已按推荐方案确认）

### 10.1 玩家移动速度与小鱼速度的 v1 默认数值

- 推荐：玩家基础速度 `200` 逻辑单位/秒；小鱼随机速度 `40–80` 逻辑单位/秒。
- 理由：竞技场为 1000×1000，玩家约 5 秒可横穿全场，适合 3 分钟对局；小鱼更慢，保证可追逐；20Hz tick 下位移清晰，且所有速度都作为服务端可配置常量，便于测试和调优。

### 10.2 客户端 E2E 工具最终选型

- 推荐：v1 使用 Flutter 官方 `integration_test`；仅在需要跨平台 UI 自动化或接 CI 设备云时再评估 Appium。
- 理由：`integration_test` 与 Flutter 工具链一致、搭建成本低、能驱动真实模拟器/真机验证双客户端一致性与前后台行为；Appium 能力更通用但环境维护成本更高，MVP 阶段收益有限。

### 10.3 心跳间隔以外的断线检测策略

- 推荐：WebSocket `close` 事件立即判为断线；应用层心跳为客户端每 5 秒 `ping`、服务端 10 秒未收到心跳判为断线；v1 不额外实现操作系统级网络状态监听。
- 理由：覆盖主动断开、进程被杀、弱网超时等主要场景，实现简单且可测试；移动端网络切换产生的连接异常可由 close 事件和心跳兜底，避免额外平台差异。

### 10.4 多实例网关的具体产品选型

- 推荐：本地开发使用 Nginx 或 Traefik 反向代理模拟网关；生产使用云厂商负载均衡 + WebSocket 粘性会话 + Redis 房间路由表。
- 理由：Nginx/Traefik 足以在本地验证粘性路由和 Redis 映射，不引入重型基础设施；生产使用成熟 LB 支持长连接与健康检查；Redis 只保存房间码到实例的路由，房间状态仍在实例内存，符合既有边界。

## 11. 执行进度记录（2026-12-28）

| 阶段 | 状态 | 验证方式 |
|---|---|---|
| Phase 0：测试映射与脚手架 | 完成 | 建立 monorepo 目录、`package.json`、服务端 `tsconfig.json`；测试文件按需求编号命名 |
| Phase 1：服务端纯游戏逻辑 | 完成 | `node --test apps/server/test/game.test.ts`：30/30 通过（确定性 tick、边界、小鱼/道具、吃鱼、互吃、加速、胜负） |
| Phase 2：房间与协议 | 完成 | `node --test apps/server/test/rooms.test.ts apps/server/test/ws.test.ts`：27 + 13 全部通过（创建/加入/满员/开始/错误码/非法消息/快照 20Hz） |
| Phase 3：断线、重连与多实例 | 完成 | `rooms.test.ts` 断线暂停/15 秒重连/双方断线；`ws.test.ts` 重连全量快照；`redis.test.ts` 使用本地 Redis 验证路由创建/删除/不可用 |
| Phase 4：Flutter 客户端 | MVP 客户端已实现 | 已实现 WebSocket 客户端、首页创建/加入房间、等待室、Flame 游戏渲染、虚拟摇杆 20Hz 输入、加速按钮、HUD；`flutter analyze` 无问题；`flutter test` 3 项通过；`flutter build apk --debug` 成功；iOS workflow 已提交并可 dispatch；E2E/后台生命周期待完善 |
| Phase 5：E2E 与网络弹性 | 部分完成 | `node --test apps/server/test/network.test.ts`：100ms 延迟 + 5% 丢包下双客户端同 tick 快照一致；Flutter E2E 待客户端 |
| Phase 6：资源释放与 Soak | 完成 | `rooms.test.ts` 的 1000 次创建/销毁无泄漏测试通过；活跃房间数归零、Redis 路由清理 |
| 自审 | 完成 | 见下方“逐条验收结果” |

全量命令与结果：

```powershell
node --test "apps/server/test/**/*.test.ts"
```

结果：**74 tests / 74 pass / 0 fail**（需要本地回环网络与本地 Redis 权限）。

### 逐条验收结果（服务端可验证项）

- REQ-03 房间创建/加入：通过；证据：`REQ03_*` 测试。
- REQ-04 最多 2 人：通过；证据：`REQ04_*`、`WS third player rejected ROOM_FULL`。
- REQ-05 房主开始：通过；证据：`REQ05_*`、`WS create/join/start`。
- REQ-06 边界：通过；证据：`REQ06_*`。
- REQ-07 输入格式：通过；证据：`REQ07_*`、`WS invalid input`。
- REQ-08 服务端权威/篡改：通过；证据：`REQ08_*`、`WS client tampering fields ignored`。
- REQ-09 小鱼：通过；证据：`REQ09_*`。
- REQ-10 互吃：通过；证据：`REQ10_*`。
- REQ-11 胜负/限时：通过；证据：`REQ11_*`、`WS game ended broadcast`。
- REQ-12 加速：通过；证据：`REQ12_*`、`WS boost cooldown error`。
- REQ-13 冷却道具：通过；证据：`REQ13_*`。
- REQ-14 状态同步：通过；证据：`REQ14_*`、`WS snapshot rate roughly 20Hz`。
- REQ-15 断线重连：通过；证据：`REQ15_*`、`WS reconnect within 15s resumes`、`WS both disconnected destroys room`。
- REQ-16 等待超时/释放：通过；证据：`REQ16_*`、`WS empty waiting room timeout destroys`。
- REQ-17 多实例路由：部分通过；证据：`redis.test.ts`；网关/多进程实机部署待联调。
- REQ-18 非法消息：通过；证据：`WS invalid JSON and unknown type`、`WS not in room input rejected`。
- REQ-19 资源释放/Soak：通过；证据：`REQ19_*`。
- REQ-20 隐私/不持久化：服务端侧通过（无账号、无个人数据）；客户端与设备侧待验证。
- REQ-01/02/21：Flutter 客户端相关；Flutter SDK 与 Android SDK 已安装，Android debug APK 构建通过；iOS 通过推送 Git 仓库后由云端 macOS/CI 构建；业务页面与 E2E 待开发。

### Android SDK 与 iOS 构建策略验证（2026-12-28）

- Android SDK：C:\Android\Sdk（platform-tools 37.0.3、platforms/android-36、build-tools 36.0.0、NDK 28.2.13676358）。
- JDK：Temurin 17.0.21.1+2（C:\JDK\jdk-17.0.21.1+2），JAVA_HOME 已设置。
- Flutter：3.50.4（stable），Dart 3.14.4；ANDROID_HOME/ANDROID_SDK_ROOT/PATH 已写入用户环境变量。
- 验证命令：lutter doctor Android toolchain √；lutter build apk --debug 成功，产物 pps/client/build/app/outputs/flutter-apk/app-debug.apk。
- iOS：不安装本地 macOS/Xcode，采用“推送 Git 仓库 -> 云端 macOS/CI 构建”方案；当前仓库尚未设置远端，待用户提供仓库地址与 CI 方式。



### Flutter E2E 与网络弹性验证（2026-12-29）

- 集成测试文件：`apps/client/integration_test/e2e_test.dart`（双客户端一致性 + 服务端权威篡改校验）。
- 本地 Windows 环境缺少 Windows SDK，无法运行 Windows 桌面集成测试；已改为通过 GitHub Actions `ubuntu-latest` + `xvfb` / `macos-latest` 运行。
- 100ms 延迟 + 丢包场景由服务端 `apps/server/test/network.test.ts` 覆盖，结果：74/74 pass。
- Flutter 单元测试：`flutter test` → 3/3 pass。
- CI 工作流：`.github/workflows/flutter-e2e.yml`（启动服务端 + 运行集成测试 + 服务端测试）。