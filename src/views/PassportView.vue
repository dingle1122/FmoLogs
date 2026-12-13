<template>
  <div class="passport-view">
    <!-- 未配置 Passport 设备 -->
    <div v-if="passportDevices.length === 0" class="empty-device-state">
      <svg
        viewBox="0 0 24 24"
        width="48"
        height="48"
        fill="none"
        stroke="currentColor"
        stroke-width="1.5"
      >
        <rect x="4" y="2" width="16" height="20" rx="2" />
        <circle cx="12" cy="10" r="3.5" />
        <line x1="8.5" y1="10" x2="15.5" y2="10" />
        <line x1="8" y1="17" x2="16" y2="17" />
      </svg>
      <h3>{{ t('passport.noDeviceTitle') }}</h3>
      <p>{{ t('passport.noDeviceHint') }}</p>
      <button class="btn-primary" @click="goSettings">{{ t('passport.goSettings') }}</button>
    </div>

    <div v-else class="passport-dashboard">
      <!-- ===== 1. 仪表盘风格 Hero 发言面板（支持双击全屏） ===== -->
      <section
        class="dashboard-hero"
        :class="{ active: isSpeakerActive }"
        :title="t('dashboard.hero.doubleClickFullscreen')"
        @dblclick="$emit('toggle-dashboard-fullscreen')"
      >
        <span
          v-if="displaySpeaker && heroElements.watermark"
          class="hero-watermark"
          aria-hidden="true"
        >
          {{ displaySpeaker.call }}
          <span v-if="displaySpeakerStampCount > 0" class="hero-watermark-count"
            >x{{ displaySpeakerStampCount }}</span
          >
        </span>

        <div
          v-if="showHeroClock || passportDevices.length > 1"
          class="speaker-clock"
          :aria-label="t('dashboard.hero.currentTime')"
        >
          <select
            v-if="passportDevices.length > 1"
            v-model="selectedDeviceId"
            class="hero-device-select"
            :aria-label="t('passport.deviceSelect')"
            @dblclick.stop
          >
            <option v-for="dev in passportDevices" :key="dev.id" :value="dev.id">
              {{ dev.name }}
            </option>
          </select>
          <span v-if="showHeroClock" class="clock-text">
            <time v-if="heroElements['local-time']" :datetime="currentLocalIso">{{
              currentLocalTimeText
            }}</time>
            <span
              v-if="heroElements['local-time'] && heroElements['utc-time']"
              class="speaker-clock-divider"
              aria-hidden="true"
              >|</span
            >
            <time v-if="heroElements['utc-time']" :datetime="currentUtcIso">{{
              currentUtcTimeText
            }}</time>
          </span>
        </div>

        <div
          v-if="displaySpeaker"
          class="hero-content"
          :class="{
            'without-clock': !showHeroClock && passportDevices.length <= 1,
            'with-stacked-clock': showStackedSpeakerClock
          }"
        >
          <div class="hero-station">
            <div v-if="heroElements.callsign" class="speaker-title">
              <div class="speaker-identity">
                <span class="speaker-callsign" :class="{ idle: !isSpeakerActive }">
                  {{ displaySpeaker.call }}
                </span>
                <span v-if="displaySpeakerStampCount > 0" class="speaker-contact-count">
                  x{{ displaySpeakerStampCount }}
                </span>
              </div>
            </div>
            <div v-if="heroElements.details" class="speaker-details">
              <span v-if="displaySpeaker.relay || deviceInfo?.relay" class="detail-tag">{{
                displaySpeaker.relay || deviceInfo?.relay
              }}</span>
              <span v-if="displaySpeaker.qth" class="detail-text">{{ displaySpeaker.qth }}</span>
              <span v-if="displaySpeaker.freq" class="detail-text mono"
                >{{ displaySpeaker.freq }} MHz</span
              >
              <span v-if="displaySpeaker.device" class="detail-text">{{
                displaySpeaker.device
              }}</span>
            </div>
          </div>

          <div v-if="heroElements.duration" class="hero-metrics">
            <div class="metric-block duration-block">
              <span>{{
                isSpeakerActive
                  ? t('dashboard.hero.durationActive')
                  : t('dashboard.hero.durationIdle')
              }}</span>
              <strong :class="{ 'idle-duration': !isSpeakerActive }">
                {{ speakerDurationText }}
              </strong>
            </div>
          </div>
        </div>

        <div v-else class="hero-empty">
          <div>
            <strong>{{ t('dashboard.hero.noSpeaker') }}</strong>
            <span>{{ deviceInfo?.relay || t('passport.info.speakingIdle') }}</span>
          </div>
        </div>
      </section>

      <div v-if="isEditingLayout" class="hero-elements-editor">
        <span>{{ t('dashboard.hero.cardTitle') }}</span>
        <label v-for="item in heroElementOptions" :key="item.id">
          <input
            type="checkbox"
            :checked="heroElements[item.id]"
            @change="setHeroElementVisible(item.id, ($event.target as HTMLInputElement).checked)"
          />
          <span>{{ item.label }}</span>
        </label>
      </div>

      <!-- ===== 可排序/可隐藏的模块列表 ===== -->
      <template v-for="panel in passportLayout" :key="panel.id">
        <!-- ===== 2. 简化为两张无标题信息卡：当前中继信息 + 本机信息 ===== -->
        <section
          v-if="panel.visible && panel.id === 'info-cards'"
          class="dashboard-section info-cards-panel"
        >
          <div v-if="isEditingLayout" class="section-header">
            <h3 class="section-title">
              <span>{{ panelLabels['info-cards'] }}</span>
            </h3>
            <span class="panel-layout-actions">
              <button
                type="button"
                :title="t('dashboard.actions.moveUp')"
                :disabled="isFirstPanel(panel.id)"
                @click="movePanel(panel.id, -1)"
              >
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m18 15-6-6-6 6" /></svg>
              </button>
              <button
                type="button"
                :title="t('dashboard.actions.moveDown')"
                :disabled="isLastPanel(panel.id)"
                @click="movePanel(panel.id, 1)"
              >
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
              </button>
              <button
                type="button"
                :title="t('dashboard.actions.hide')"
                @click="setPanelVisible(panel.id, false)"
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M3 3 21 21" />
                  <path d="M10.6 10.7a2 2 0 0 0 2.7 2.7" />
                  <path d="M9.4 5.2A10.8 10.8 0 0 1 12 5c6.5 0 10 7 10 7a18.6 18.6 0 0 1-2.1 3.1" />
                  <path d="M6.6 6.6C3.6 8.4 2 12 2 12s3.5 7 10 7a10.7 10.7 0 0 0 5.4-1.4" />
                </svg>
              </button>
            </span>
          </div>

          <div class="station-info-strip">
            <!-- 卡片 1：当前中继信息（点击切换信道，纯数字展示在线/峰值） -->
            <button
              type="button"
              class="station-info-card station-info-card-action"
              :disabled="!deviceInfo || relaySwitching"
              @click="openRelayModal"
            >
              <div class="info-card-content">
                <strong class="info-card-main">
                  <span>{{ deviceInfo?.relay || '--' }}</span>
                  <span class="relay-arrow">▼</span>
                </strong>
                <span class="info-card-sub mono">
                  {{ deviceInfo ? `${deviceInfo.online} / ${deviceInfo.peak}` : '--' }}
                </span>
              </div>
              <svg class="station-info-watermark" viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="12" cy="12" r="2.5" />
                <path d="M8.5 8.5a5 5 0 0 0 0 7" />
                <path d="M15.5 8.5a5 5 0 0 1 0 7" />
                <path d="M5.5 5.5a9.2 9.2 0 0 0 0 13" />
                <path d="M18.5 5.5a9.2 9.2 0 0 1 0 13" />
              </svg>
            </button>

            <!-- 卡片 2：本机信息（呼号 + 网格与解析地址分行显示） -->
            <div class="station-info-card">
              <div class="info-card-content">
                <div class="info-main-row">
                  <strong class="info-card-main info-card-callsign">{{
                    deviceInfo?.call || '--'
                  }}</strong>
                  <button
                    type="button"
                    class="info-inline-action"
                    :disabled="infoLoading"
                    @click="refreshDeviceInfo(true)"
                  >
                    {{ infoLoading ? t('common.status.refreshing') : t('passport.refreshInfo') }}
                  </button>
                </div>
                <span class="info-card-sub mono">{{ deviceInfo?.grid || '--' }}</span>
                <span v-if="resolvedGridAddress" class="info-card-sub info-card-addr">{{
                  resolvedGridAddress
                }}</span>
              </div>
              <svg class="station-info-watermark" viewBox="0 0 24 24" aria-hidden="true">
                <rect x="4" y="2" width="16" height="20" rx="2" />
                <circle cx="12" cy="10" r="3" />
                <line x1="8" y1="17" x2="16" y2="17" />
              </svg>
            </div>
          </div>
        </section>

        <!-- ===== 2.5 发言历史（与 FMO 一致，本地持久化 1 小时） ===== -->
        <section
          v-else-if="panel.visible && panel.id === 'speaking-history'"
          class="dashboard-section history-panel"
        >
          <div class="section-header">
            <h3 class="section-title">
              <span>{{ t('dashboard.panels.speakingHistory') }}</span>
            </h3>
            <div v-if="isEditingLayout" class="section-actions">
              <span class="panel-layout-actions">
                <button
                  type="button"
                  :title="t('dashboard.actions.moveUp')"
                  :disabled="isFirstPanel(panel.id)"
                  @click="movePanel(panel.id, -1)"
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m18 15-6-6-6 6" /></svg>
                </button>
                <button
                  type="button"
                  :title="t('dashboard.actions.moveDown')"
                  :disabled="isLastPanel(panel.id)"
                  @click="movePanel(panel.id, 1)"
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
                </button>
                <button
                  type="button"
                  :title="t('dashboard.actions.hide')"
                  @click="setPanelVisible(panel.id, false)"
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M3 3 21 21" />
                    <path d="M10.6 10.7a2 2 0 0 0 2.7 2.7" />
                    <path
                      d="M9.4 5.2A10.8 10.8 0 0 1 12 5c6.5 0 10 7 10 7a18.6 18.6 0 0 1-2.1 3.1"
                    />
                    <path d="M6.6 6.6C3.6 8.4 2 12 2 12s3.5 7 10 7a10.7 10.7 0 0 0 5.4-1.4" />
                  </svg>
                </button>
              </span>
            </div>
          </div>

          <div class="history-list">
            <div v-if="speakingHistory.length === 0" class="empty-state">
              <div class="empty-state-copy">
                <strong>{{ t('dashboard.empty.historyTitle') }}</strong>
                <span>{{ t('dashboard.empty.historyDesc') }}</span>
              </div>
            </div>

            <div
              v-for="(record, index) in speakingHistory"
              :key="record.call"
              class="history-row"
              :class="{
                active: record.endTime === null,
                self: isOwnCallsign(record.call),
                clickable: !isOwnCallsign(record.call)
              }"
              @click="!isOwnCallsign(record.call) && jumpToStamp(record.call)"
            >
              <span class="history-index-bg" aria-hidden="true">{{ index + 1 }}</span>
              <div class="history-name">
                <div class="history-topline">
                  <strong :class="{ on: record.endTime === null }">{{ record.call }}</strong>
                  <span class="contact-count">
                    <span v-if="isOwnCallsign(record.call)" class="self-label">{{
                      t('dashboard.labels.self')
                    }}</span>
                    <template v-else-if="stampHitCountMap.has(record.call)">
                      x{{ stampHitCountMap.get(record.call) }}
                    </template>
                  </span>
                </div>

                <div class="history-meta">
                  <span v-if="record.relay" class="detail-tag">{{ record.relay }}</span>
                  <span class="history-address">{{
                    [record.qth, record.freq ? `${record.freq} MHz` : '', record.device]
                      .filter(Boolean)
                      .join(' · ')
                  }}</span>
                </div>
              </div>

              <div class="history-times">
                <span class="history-time-summary" :class="{ on: record.endTime === null }">
                  <template v-if="record.endTime === null">{{
                    t('dashboard.labels.speaking')
                  }}</template>
                  <template v-else>{{ formatTimeAgo(record.endTime) }}</template>
                  {{
                    formatDurationMmSs(Math.max(0, (record.endTime ?? nowTick) - record.startTime))
                  }}
                </span>
              </div>
            </div>
          </div>
        </section>

        <!-- ===== 3. 大模块一：章册记录（参考仪表盘今日通联记录样式，搜索/排序独立在网格外） ===== -->
        <section
          v-else-if="panel.visible && panel.id === 'stamps'"
          ref="stampsSectionRef"
          class="dashboard-section stamps-section"
        >
          <div class="section-header">
            <h3 class="section-title">
              <span>{{ t('passport.tabs.stamps') }}</span>
              <span v-if="stamps.length > 0" class="section-count mono">
                {{ filteredStamps.length }} / {{ totalAllStampHits }}
              </span>
            </h3>
            <div class="section-actions">
              <button
                class="btn-secondary btn-sm"
                :disabled="stampsLoading"
                @click="loadStamps(true)"
              >
                {{
                  stampsLoading
                    ? stampsProgress.total > 0
                      ? t('passport.stamps.loading', {
                          current: stampsProgress.current,
                          total: stampsProgress.total
                        })
                      : t('common.status.loading')
                    : t('passport.stamps.refresh')
                }}
              </button>
              <button
                class="btn-secondary btn-sm"
                :disabled="filteredStamps.length === 0"
                @click="exportStampsCsv"
              >
                {{ t('passport.stamps.exportCsv') }}
              </button>
              <span v-if="isEditingLayout" class="panel-layout-actions">
                <button
                  type="button"
                  :title="t('dashboard.actions.moveUp')"
                  :disabled="isFirstPanel(panel.id)"
                  @click="movePanel(panel.id, -1)"
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m18 15-6-6-6 6" /></svg>
                </button>
                <button
                  type="button"
                  :title="t('dashboard.actions.moveDown')"
                  :disabled="isLastPanel(panel.id)"
                  @click="movePanel(panel.id, 1)"
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
                </button>
                <button
                  type="button"
                  :title="t('dashboard.actions.hide')"
                  @click="setPanelVisible(panel.id, false)"
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M3 3 21 21" />
                    <path d="M10.6 10.7a2 2 0 0 0 2.7 2.7" />
                    <path
                      d="M9.4 5.2A10.8 10.8 0 0 1 12 5c6.5 0 10 7 10 7a18.6 18.6 0 0 1-2.1 3.1"
                    />
                    <path d="M6.6 6.6C3.6 8.4 2 12 2 12s3.5 7 10 7a10.7 10.7 0 0 0 5.4-1.4" />
                  </svg>
                </button>
              </span>
            </div>
          </div>

          <!-- 独立搜索与排序栏（不与下方记录挤在同一个框里） -->
          <div class="stamps-filter-bar">
            <div class="search-box">
              <input
                v-model="stampSearch"
                type="text"
                class="search-input"
                :placeholder="t('passport.stamps.searchPlaceholder')"
              />
              <button
                v-if="stampSearch"
                type="button"
                class="search-clear-btn"
                :title="t('passport.stamps.clearSearch')"
                :aria-label="t('passport.stamps.clearSearch')"
                @click="stampSearch = ''"
              >
                &times;
              </button>
            </div>
            <select v-model="stampSort" class="sort-select">
              <option value="last">{{ t('passport.stamps.sortLast') }}</option>
              <option value="count">{{ t('passport.stamps.sortCount') }}</option>
              <option value="first">{{ t('passport.stamps.sortFirst') }}</option>
            </select>
          </div>

          <!-- 参考仪表盘今日通联记录的卡片网格（不限日期，大数据量分批渲染） -->
          <div class="contact-list">
            <div v-if="stampsLoading && filteredStamps.length === 0" class="empty-state">
              <div class="empty-state-copy">
                <strong>{{ t('common.status.loading') }}</strong>
              </div>
            </div>

            <div v-else-if="filteredStamps.length === 0" class="empty-state">
              <div class="empty-state-copy">
                <strong>{{ t('passport.stamps.empty') }}</strong>
              </div>
            </div>

            <div v-for="(item, index) in displayedStamps" :key="item.c" class="contact-row">
              <span class="contact-index-bg" aria-hidden="true">{{ index + 1 }}</span>
              <div class="contact-name">
                <div class="contact-topline">
                  <strong>{{ item.c || '-' }}</strong>
                  <span class="contact-record-count">x{{ item.t }}</span>
                </div>

                <div class="contact-times-block">
                  <div class="time-row">
                    <span class="time-key">{{ t('logs.oldFriends.firstContact') }}</span>
                    <span class="time-val">{{ formatStampDate(item.f) }}</span>
                  </div>
                  <div class="time-row">
                    <span class="time-key">{{ t('logs.oldFriends.latestContact') }}</span>
                    <span class="time-val">
                      <span>{{ formatStampDate(item.l) }}</span>
                      <span v-if="formatStampTime(item.l)">{{ formatStampTime(item.l) }}</span>
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div v-if="remainingStampsCount > 0" class="stamps-more-bar">
            <button type="button" class="btn-secondary btn-sm" @click="loadMoreStamps">
              {{ t('passport.stamps.loadMore', { count: remainingStampsCount }) }}
            </button>
            <button type="button" class="btn-secondary btn-sm" @click="showAllStamps">
              {{ t('passport.stamps.showAll') }}
            </button>
          </div>
        </section>

        <!-- ===== 4. 大模块二：点名台 ===== -->
        <section
          v-else-if="panel.visible && panel.id === 'roll'"
          class="dashboard-section roll-section"
        >
          <div class="section-header">
            <h3 class="section-title">
              <span>{{ t('passport.tabs.roll') }}</span>
              <span
                class="roll-status-pill"
                :class="{ running: rollStarted, stopped: !rollStarted && rollZero !== null }"
              >
                {{
                  rollStarted
                    ? t('passport.roll.statusRunning')
                    : rollZero !== null
                      ? t('passport.roll.statusStopped')
                      : t('passport.roll.statusIdle')
                }}
              </span>
            </h3>
            <div class="section-actions">
              <button
                :class="rollStarted ? 'btn-secondary btn-sm' : 'btn-primary btn-sm'"
                @click="toggleRoll"
              >
                {{ rollStarted ? t('passport.roll.stop') : t('passport.roll.start') }}
              </button>
              <button
                class="btn-secondary btn-sm"
                :disabled="rollRows.length === 0"
                @click="exportRollCsv"
              >
                {{ t('passport.roll.exportCsv') }}
              </button>
              <button
                v-if="rollRows.length > 0 && !rollStarted"
                class="btn-text-danger btn-sm"
                @click="clearRollRows"
              >
                {{ t('passport.roll.clear') }}
              </button>
              <span v-if="isEditingLayout" class="panel-layout-actions">
                <button
                  type="button"
                  :title="t('dashboard.actions.moveUp')"
                  :disabled="isFirstPanel(panel.id)"
                  @click="movePanel(panel.id, -1)"
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m18 15-6-6-6 6" /></svg>
                </button>
                <button
                  type="button"
                  :title="t('dashboard.actions.moveDown')"
                  :disabled="isLastPanel(panel.id)"
                  @click="movePanel(panel.id, 1)"
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
                </button>
                <button
                  type="button"
                  :title="t('dashboard.actions.hide')"
                  @click="setPanelVisible(panel.id, false)"
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M3 3 21 21" />
                    <path d="M10.6 10.7a2 2 0 0 0 2.7 2.7" />
                    <path
                      d="M9.4 5.2A10.8 10.8 0 0 1 12 5c6.5 0 10 7 10 7a18.6 18.6 0 0 1-2.1 3.1"
                    />
                    <path d="M6.6 6.6C3.6 8.4 2 12 2 12s3.5 7 10 7a10.7 10.7 0 0 0 5.4-1.4" />
                  </svg>
                </button>
              </span>
            </div>
          </div>

          <div class="roll-meta-bar">
            <div class="roll-stat">
              <span class="roll-stat-label">{{ t('passport.roll.arrivedCount') }}</span>
              <span class="roll-stat-val accent">{{ rollRows.length }}</span>
              <span v-if="t('passport.roll.unitPerson')" class="roll-stat-unit">{{
                t('passport.roll.unitPerson')
              }}</span>
            </div>
            <div class="roll-stat">
              <span class="roll-stat-label">{{ t('passport.roll.elapsed') }}</span>
              <span class="roll-stat-val mono">{{ formattedElapsed }}</span>
            </div>
            <form class="roll-manual-form" @submit.prevent="addManualRollCall">
              <input
                v-model="manualRollCall"
                type="text"
                class="roll-manual-input"
                :placeholder="t('passport.roll.manualAddPlaceholder')"
              />
              <button type="submit" class="btn-secondary btn-sm" :disabled="!manualRollCall.trim()">
                {{ t('passport.roll.manualAddBtn') }}
              </button>
            </form>
            <span class="inline-tip">{{ t('passport.roll.inlineEditTip') }}</span>
          </div>

          <div v-if="rollRows.length > 0">
            <!-- 桌面端表格 -->
            <div class="table-wrap desktop-only">
              <table class="data-table roll-table">
                <colgroup>
                  <col class="col-w-idx" />
                  <col class="col-w-call" />
                  <col class="col-w-first" />
                  <col class="col-w-freq" />
                  <col class="col-w-device" />
                  <col class="col-w-qth" />
                  <col class="col-w-ant" />
                  <col class="col-w-cnt" />
                  <col class="col-w-act" />
                </colgroup>
                <thead>
                  <tr>
                    <th class="col-num">{{ t('passport.roll.colIndex') }}</th>
                    <th>{{ t('passport.roll.colCallsign') }}</th>
                    <th>{{ t('passport.roll.colFirst') }}</th>
                    <th>{{ t('passport.roll.colFreq') }}</th>
                    <th>{{ t('passport.roll.colDevice') }}</th>
                    <th>{{ t('passport.roll.colQth') }}</th>
                    <th>{{ t('passport.roll.colAntenna') }}</th>
                    <th class="col-num">{{ t('passport.roll.colCount') }}</th>
                    <th class="col-num"></th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="(row, idx) in rollRows" :key="row.call" :class="{ hot: row.hot }">
                    <td class="col-num dim">{{ idx + 1 }}</td>
                    <td class="callsign-cell">{{ row.call }}</td>
                    <td class="mono dim">{{ formatWallTime(row.first) }}</td>
                    <td
                      v-for="field in editableFields"
                      :key="field"
                      class="editable-cell"
                      :class="{
                        mono: field === 'f',
                        'is-editing':
                          editingCell && editingCell.idx === idx && editingCell.field === field
                      }"
                      :title="row[field] || t('passport.roll.editHint')"
                      @click="startCellEdit(idx, field)"
                    >
                      <span
                        class="cell-text"
                        :class="{
                          'cell-ph': !row[field],
                          'is-hidden':
                            editingCell && editingCell.idx === idx && editingCell.field === field
                        }"
                        >{{ row[field] || '--' }}</span
                      >
                      <input
                        v-if="editingCell && editingCell.idx === idx && editingCell.field === field"
                        ref="cellInputRef"
                        v-model="editingValue"
                        type="text"
                        class="cell-input cell-input-overlay"
                        :placeholder="fieldPlaceholder(field)"
                        @keydown="handleCellKeydown"
                        @blur="commitCellEdit(true)"
                        @click.stop
                      />
                    </td>
                    <td class="col-num mono">{{ row.n }}</td>
                    <td class="col-num">
                      <button
                        type="button"
                        class="row-del-btn"
                        :title="t('settings.fmo.delete')"
                        @click="removeRollRow(idx)"
                      >
                        &times;
                      </button>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <!-- 移动端卡片列表 -->
            <div class="mobile-cards">
              <div
                v-for="(row, idx) in rollRows"
                :key="row.call"
                class="m-card"
                :class="{ hot: row.hot }"
              >
                <div class="m-card-head">
                  <div class="m-card-title">
                    <span class="dim mono">#{{ idx + 1 }}</span>
                    <span class="callsign-cell">{{ row.call }}</span>
                    <span class="dim mono m-time">{{ formatWallTime(row.first) }}</span>
                  </div>
                  <div class="m-card-right">
                    <span class="dim mono">x{{ row.n }}</span>
                    <button
                      type="button"
                      class="row-del-btn"
                      :title="t('settings.fmo.delete')"
                      @click="removeRollRow(idx)"
                    >
                      &times;
                    </button>
                  </div>
                </div>
                <div class="m-roll-grid">
                  <div
                    v-for="field in editableFields"
                    :key="field"
                    class="m-roll-field"
                    @click="startCellEdit(idx, field)"
                  >
                    <span class="m-lbl">{{ fieldLabel(field) }}</span>
                    <div class="m-roll-val">
                      <input
                        v-if="editingCell && editingCell.idx === idx && editingCell.field === field"
                        ref="cellInputRef"
                        v-model="editingValue"
                        type="text"
                        class="cell-input m-cell-input"
                        :placeholder="fieldPlaceholder(field)"
                        @keydown="handleCellKeydown"
                        @blur="commitCellEdit(true)"
                        @click.stop
                      />
                      <span v-else-if="row[field]" :class="{ mono: field === 'f' }">{{
                        row[field]
                      }}</span>
                      <span v-else class="cell-ph">--</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div v-else class="empty-state">
            <div class="empty-state-copy">
              <strong>
                {{
                  rollStarted
                    ? t('passport.roll.emptyRunning')
                    : rollZero !== null
                      ? t('passport.roll.emptyStopped')
                      : t('passport.roll.emptyIdle')
                }}
              </strong>
            </div>
          </div>
        </section>
      </template>

      <div v-if="isEditingLayout && hiddenPanels.length" class="hidden-panels">
        <span>{{ t('dashboard.actions.hiddenPanels') }}</span>
        <button
          v-for="panel in hiddenPanels"
          :key="panel.id"
          type="button"
          @click="setPanelVisible(panel.id, true)"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
            <circle cx="12" cy="12" r="3" />
          </svg>
          {{ panelLabels[panel.id] }}
        </button>
      </div>

      <section
        ref="layoutSectionRef"
        class="dashboard-layout-section"
        :class="{ editing: isEditingLayout }"
      >
        <div class="dashboard-layout-section-divider" aria-hidden="true"></div>
        <div class="dashboard-layout-drawer">
          <div class="dashboard-layout-toolbar" :class="{ editing: isEditingLayout }">
            <button
              v-if="!isEditingLayout"
              class="dashboard-layout-text-button"
              type="button"
              :title="t('dashboard.actions.editLayout')"
              @click="isEditingLayout = true"
            >
              {{ t('dashboard.actions.editLayout') }}
            </button>
            <template v-else>
              <button
                class="dashboard-layout-text-button is-primary"
                type="button"
                :title="t('dashboard.actions.finishEditTitle')"
                @click="finishLayoutEditing"
              >
                {{ t('dashboard.actions.finishEdit') }}
              </button>
              <button
                class="dashboard-layout-text-button"
                type="button"
                :title="t('dashboard.actions.resetDefaultTitle')"
                @click="resetLayoutAndFinish"
              >
                {{ t('dashboard.actions.resetDefault') }}
              </button>
            </template>
          </div>
        </div>
      </section>
    </div>

    <!-- Passport 信道切换弹框（复用 StationListModal） -->
    <StationListModal
      :visible="showRelayModal"
      :station-list="passportStations"
      :current-station="currentPassportStation"
      :loading="relayListLoading"
      :importing="relaySwitching"
      @close="showRelayModal = false"
      @refresh="loadPassportStations"
      @select="handleSelectRelay"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import type {
  PassportInfoResponse,
  PassportRollEvent,
  PassportSourceClient,
  PassportStampItem,
  PassportStationItem
} from '@fmologs/adapter-passport'
import { getBridge, getPooledFmoClient } from '@/bridge'
import { t } from '@/i18n'
import { gridToAddress } from '@/platform/gridService'
import { useSettingsStore } from '@/stores/settingsStore'
import { useSpeakingStatusStore } from '@/stores/speakingStore'
import { formatDateTime, formatIsoDateTime, unixSecondsToDate } from '@/utils/dateTime'
import {
  formatDurationMmSs,
  formatTimeAgo,
  formatTimestampMinute
} from '@/components/home/constants'
import StationListModal from '@/components/home/modals/StationListModal.vue'
import toast from '@/composables/useToast'
import confirmDialog from '@/composables/useConfirm'

defineEmits(['toggle-dashboard-fullscreen'])

type EditableField = 'f' | 'r' | 'q' | 'a'
type StampSortKey = 'last' | 'count' | 'first'
type PassportPanelId = 'info-cards' | 'speaking-history' | 'stamps' | 'roll'
type PassportHeroElementId =
  | 'local-time'
  | 'utc-time'
  | 'watermark'
  | 'callsign'
  | 'details'
  | 'duration'

interface PassportPanelLayout {
  id: PassportPanelId
  visible: boolean
}

const DEFAULT_PASSPORT_LAYOUT: PassportPanelLayout[] = [
  { id: 'info-cards', visible: true },
  { id: 'speaking-history', visible: true },
  { id: 'stamps', visible: true },
  { id: 'roll', visible: true }
]

const DEFAULT_HERO_ELEMENTS: Record<PassportHeroElementId, boolean> = {
  'local-time': true,
  'utc-time': true,
  watermark: true,
  callsign: true,
  details: true,
  duration: true
}

const LAYOUT_LS_KEY = 'fmologs_passport_layout_v1'
const HERO_LS_KEY = 'fmologs_passport_hero_v1'
const SPEAKING_META_LS_PREFIX = 'fmologs_passport_speaking_meta_v1:'
const SPEAKING_HISTORY_TTL_MS = 60 * 60 * 1000

function loadPassportLayout(): PassportPanelLayout[] {
  try {
    const raw = localStorage.getItem(LAYOUT_LS_KEY)
    if (!raw) return DEFAULT_PASSPORT_LAYOUT.map((p) => ({ ...p }))
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return DEFAULT_PASSPORT_LAYOUT.map((p) => ({ ...p }))
    const known = new Set<PassportPanelId>(['info-cards', 'speaking-history', 'stamps', 'roll'])
    const list: PassportPanelLayout[] = []
    for (const item of parsed) {
      if (item && known.has(item.id) && !list.some((p) => p.id === item.id)) {
        list.push({ id: item.id, visible: item.visible !== false })
      }
    }
    for (const def of DEFAULT_PASSPORT_LAYOUT) {
      if (!list.some((p) => p.id === def.id)) {
        if (def.id === 'speaking-history') {
          const infoIdx = list.findIndex((p) => p.id === 'info-cards')
          list.splice(infoIdx >= 0 ? infoIdx + 1 : 0, 0, { ...def })
        } else {
          list.push({ ...def })
        }
      }
    }
    return list
  } catch {
    return DEFAULT_PASSPORT_LAYOUT.map((p) => ({ ...p }))
  }
}

function loadHeroElements(): Record<PassportHeroElementId, boolean> {
  try {
    const raw = localStorage.getItem(HERO_LS_KEY)
    if (!raw) return { ...DEFAULT_HERO_ELEMENTS }
    const parsed = JSON.parse(raw)
    return {
      'local-time': parsed?.['local-time'] !== false,
      'utc-time': parsed?.['utc-time'] !== false,
      watermark: parsed?.watermark !== false,
      callsign: parsed?.callsign !== false,
      details: parsed?.details !== false,
      duration: parsed?.duration !== false
    }
  } catch {
    return { ...DEFAULT_HERO_ELEMENTS }
  }
}

interface RollRow {
  call: string
  first: number
  last: number
  n: number
  f: string
  r: string
  q: string
  a: string
  hot?: boolean
}

interface PassportSpeakingRecord {
  call: string
  relay: string
  freq: string
  device: string
  qth: string
  startTime: number
  endTime: number | null
}

const editableFields: EditableField[] = ['f', 'r', 'q', 'a']

const router = useRouter()
const settingsStore = useSettingsStore()
const speakingStore = useSpeakingStatusStore()

const passportDevices = computed(() =>
  settingsStore.addressList.filter((a) => a.sourceType === 'passport')
)

const selectedDeviceId = ref<string>('')
const selectedDevice = computed(
  () => passportDevices.value.find((d) => d.id === selectedDeviceId.value) || null
)

// ===== 布局编辑（与仪表盘一致） =====
const isEditingLayout = ref(false)
const layoutSectionRef = ref<HTMLElement | null>(null)
const passportLayout = ref<PassportPanelLayout[]>(loadPassportLayout())
const heroElements = ref<Record<PassportHeroElementId, boolean>>(loadHeroElements())

const showHeroClock = computed(() =>
  Boolean(heroElements.value['local-time'] || heroElements.value['utc-time'])
)
const showStackedSpeakerClock = computed(() =>
  Boolean(heroElements.value['local-time'] && heroElements.value['utc-time'])
)

const panelLabels = computed<Record<PassportPanelId, string>>(() => ({
  'info-cards': t('dashboard.panels.reachabilityInfo'),
  'speaking-history': t('dashboard.panels.speakingHistory'),
  stamps: t('passport.tabs.stamps'),
  roll: t('passport.tabs.roll')
}))

const heroElementOptions = computed<Array<{ id: PassportHeroElementId; label: string }>>(() => [
  { id: 'local-time', label: t('dashboard.hero.elements.localTime') },
  { id: 'utc-time', label: t('dashboard.hero.elements.utcTime') },
  { id: 'watermark', label: t('dashboard.hero.elements.watermark') },
  { id: 'callsign', label: t('dashboard.hero.elements.callsign') },
  { id: 'details', label: t('dashboard.hero.elements.serverName') },
  { id: 'duration', label: t('dashboard.hero.elements.duration') }
])

const visiblePanels = computed(() => passportLayout.value.filter((p) => p.visible))
const hiddenPanels = computed(() => passportLayout.value.filter((p) => !p.visible))

function persistLayout(): void {
  try {
    localStorage.setItem(LAYOUT_LS_KEY, JSON.stringify(passportLayout.value))
    localStorage.setItem(HERO_LS_KEY, JSON.stringify(heroElements.value))
  } catch {
    /* ignore */
  }
}

function isFirstPanel(id: PassportPanelId): boolean {
  return visiblePanels.value[0]?.id === id
}

function isLastPanel(id: PassportPanelId): boolean {
  return visiblePanels.value[visiblePanels.value.length - 1]?.id === id
}

function movePanel(id: PassportPanelId, delta: -1 | 1): void {
  const list = [...passportLayout.value]
  const curIdx = list.findIndex((p) => p.id === id)
  if (curIdx === -1) return
  let targetIdx = curIdx + delta
  while (targetIdx >= 0 && targetIdx < list.length && !list[targetIdx]?.visible) {
    targetIdx += delta
  }
  if (targetIdx < 0 || targetIdx >= list.length) return
  const [moved] = list.splice(curIdx, 1)
  if (moved) list.splice(targetIdx, 0, moved)
  passportLayout.value = list
  persistLayout()
}

function setPanelVisible(id: PassportPanelId, visible: boolean): void {
  passportLayout.value = passportLayout.value.map((p) => (p.id === id ? { ...p, visible } : p))
  persistLayout()
}

function setHeroElementVisible(id: PassportHeroElementId, visible: boolean): void {
  heroElements.value = { ...heroElements.value, [id]: visible }
  persistLayout()
}

function scrollLayoutControlsIntoView(): void {
  if (typeof window === 'undefined') return
  nextTick(() => {
    requestAnimationFrame(() => {
      const container = layoutSectionRef.value?.closest('.passport-view') as HTMLElement | null
      if (container && container.scrollHeight > container.clientHeight) {
        container.scrollTo({ top: 0, behavior: 'smooth' })
        return
      }
      if (container?.scrollIntoView) {
        container.scrollIntoView({ block: 'start', behavior: 'smooth' })
        return
      }
      window.scrollTo({ top: 0, behavior: 'smooth' })
    })
  })
}

function finishLayoutEditing(): void {
  isEditingLayout.value = false
  scrollLayoutControlsIntoView()
}

function resetLayoutAndFinish(): void {
  passportLayout.value = DEFAULT_PASSPORT_LAYOUT.map((p) => ({ ...p }))
  heroElements.value = { ...DEFAULT_HERO_ELEMENTS }
  persistLayout()
  isEditingLayout.value = false
  scrollLayoutControlsIntoView()
}

watch(isEditingLayout, (editing) => {
  if (editing) {
    scrollLayoutControlsIntoView()
  }
})

// ===== 实时时钟（与仪表盘一致：完整日期 + 时间 + 时区） =====
const nowTick = ref(Date.now())
let clockTimer: ReturnType<typeof setInterval> | null = null
let historyCleanupTimer: ReturnType<typeof setInterval> | null = null

function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`
}

const currentDate = computed(() => new Date(nowTick.value))
const currentLocalIso = computed(() => formatIsoDateTime(currentDate.value, 'local'))
const currentUtcIso = computed(() => formatIsoDateTime(currentDate.value, 'utc'))
const currentLocalTimeText = computed(() =>
  formatDateTime(currentDate.value, { timeZone: 'local', showUtcOffset: true })
)
const currentUtcTimeText = computed(() =>
  formatDateTime(currentDate.value, { timeZone: 'utc', showUtcOffset: true })
)

// ===== 设备信息与网格地址 =====
const deviceInfo = ref<PassportInfoResponse | null>(null)
const infoLoading = ref(false)
const resolvedGridAddress = ref('')
let gridResolveSeq = 0

// ===== Passport 信道列表弹框 =====
const showRelayModal = ref(false)
const passportStations = ref<Array<PassportStationItem & { isPinned: boolean }>>([])
const relayListLoading = ref(false)
const relaySwitching = ref(false)

const currentPassportStation = computed(() => {
  const relayName = deviceInfo.value?.relay?.trim()
  if (!relayName) return null
  const matched = passportStations.value.find((s) => s.name === relayName)
  return matched || { uid: -1, name: relayName }
})

function formatGridAddress(
  addr: {
    country?: string
    province?: string
    city?: string
    district?: string
  } | null
): string {
  if (!addr) return ''
  const parts: string[] = []
  for (const seg of [addr.province, addr.city, addr.district]) {
    const clean = (seg || '').trim()
    if (clean && !parts.includes(clean)) parts.push(clean)
  }
  if (parts.length > 0) return parts.join(' ')
  return (addr.country || '').trim()
}

async function resolveCurrentGrid(grid?: string): Promise<void> {
  const seq = ++gridResolveSeq
  const cleanGrid = (grid || '').trim()
  if (!cleanGrid) {
    resolvedGridAddress.value = ''
    return
  }
  const addr = await gridToAddress(cleanGrid)
  if (seq !== gridResolveSeq) return
  resolvedGridAddress.value = formatGridAddress(addr)
}

async function loadPassportStations(): Promise<void> {
  const client = getSelectedClient()
  if (!client || relayListLoading.value) return
  relayListLoading.value = true
  try {
    const list = await client.stationControl.getAllStations()
    passportStations.value = list.map((s) => ({ ...s, isPinned: false }))
    const latest = client.getLatestInfo()
    if (latest) {
      deviceInfo.value = latest
      void resolveCurrentGrid(latest.grid)
    }
  } catch (err: any) {
    toast.error(
      err?.message
        ? `${t('realtime.station.refreshListFailed')}: ${err.message}`
        : t('realtime.station.refreshListFailed')
    )
  } finally {
    relayListLoading.value = false
  }
}

function openRelayModal(): void {
  showRelayModal.value = true
  if (passportStations.value.length === 0) {
    void loadPassportStations()
  }
}

async function handleSelectRelay(uid: number | string): Promise<void> {
  const client = getSelectedClient()
  if (!client || relaySwitching.value) return
  relaySwitching.value = true
  try {
    const res = await client.stationControl.setCurrentStation(uid)
    if (res?.ok) {
      showRelayModal.value = false
      await refreshDeviceInfo(false)
      if (res.async) {
        setTimeout(() => {
          void refreshDeviceInfo(false)
        }, 1800)
      }
    }
  } catch (err: any) {
    toast.error(err?.message || t('realtime.station.switchFailed'))
  } finally {
    relaySwitching.value = false
  }
}

// ===== Hero 发言状态与本地发言历史（与 FMO 一致：appData.speakingHistory 持久化 1 小时） =====
const speakingHistory = ref<PassportSpeakingRecord[]>([])
let speakerSilenceTimer: ReturnType<typeof setTimeout> | null = null
const SPEAKER_SILENCE_MS = 5000

const ownCallsign = computed(() => (deviceInfo.value?.call || '').trim().toUpperCase())
function isOwnCallsign(call: string): boolean {
  return Boolean(ownCallsign.value && call.trim().toUpperCase() === ownCallsign.value)
}

const displaySpeaker = computed<PassportSpeakingRecord | null>(
  () => speakingHistory.value[0] || null
)

const displaySpeakerStampCount = computed(() => {
  const call = displaySpeaker.value?.call
  if (!call) return 0
  return stampHitCountMap.value.get(call.trim().toUpperCase()) || 0
})

const isSpeakerActive = computed(() =>
  Boolean(displaySpeaker.value && displaySpeaker.value.endTime === null)
)

const speakerDurationText = computed(() => {
  const sp = displaySpeaker.value
  if (!sp) return '00:00'
  const end = sp.endTime ?? nowTick.value
  return formatDurationMmSs(Math.max(0, end - sp.startTime))
})

function loadSpeakingMetaMap(
  deviceId: string
): Record<string, { freq?: string; device?: string; qth?: string; relay?: string }> {
  try {
    const raw = localStorage.getItem(`${SPEAKING_META_LS_PREFIX}${deviceId}`)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function saveSpeakingMetaMap(deviceId: string, list: PassportSpeakingRecord[]): void {
  try {
    const map: Record<string, { freq?: string; device?: string; qth?: string; relay?: string }> = {}
    for (const r of list) {
      if (r.freq || r.device || r.qth || r.relay) {
        map[r.call] = {
          freq: r.freq || undefined,
          device: r.device || undefined,
          qth: r.qth || undefined,
          relay: r.relay || undefined
        }
      }
    }
    localStorage.setItem(`${SPEAKING_META_LS_PREFIX}${deviceId}`, JSON.stringify(map))
  } catch {
    /* ignore */
  }
}

function persistSpeakingHistory(deviceId: string, nowMs = Date.now()): void {
  if (!deviceId) return
  const list = speakingHistory.value
  saveSpeakingMetaMap(deviceId, list)
  const payload = list
    .filter((r) => Boolean(r.call))
    .map((r) => ({
      sourceId: deviceId,
      callsign: r.call,
      serverName: r.relay || undefined,
      startedAt: Math.max(0, Math.floor(r.startTime || nowMs)),
      lastSeenAt: Math.max(0, Math.floor(r.endTime ?? r.startTime ?? nowMs))
    }))
  void getBridge()
    .appData.speakingHistory.save(deviceId, payload, nowMs)
    .catch(() => {})
}

function cleanupExpiredSpeakingHistory(): void {
  const cutoff = Date.now() - SPEAKING_HISTORY_TTL_MS
  const before = speakingHistory.value.length
  const filtered = speakingHistory.value.filter(
    (r) => r.endTime === null || (r.endTime || r.startTime) > cutoff
  )
  if (filtered.length !== before) {
    speakingHistory.value = filtered
    if (selectedDeviceId.value) {
      persistSpeakingHistory(selectedDeviceId.value)
    }
  }
}

async function hydrateSpeakingHistory(deviceId: string): Promise<void> {
  if (!deviceId) {
    speakingHistory.value = []
    return
  }
  const cutoff = Date.now() - SPEAKING_HISTORY_TTL_MS
  const metaMap = loadSpeakingMetaMap(deviceId)
  const merged = new Map<string, PassportSpeakingRecord>()

  try {
    const items = await getBridge().appData.speakingHistory.load(deviceId)
    if (selectedDeviceId.value !== deviceId) return
    for (const item of items) {
      const lastSeen = item.lastSeenAt || item.startedAt
      if (lastSeen <= cutoff) continue
      const call = item.callsign.trim().toUpperCase()
      if (!call) continue
      const meta = metaMap[call]
      merged.set(call, {
        call,
        relay: item.serverName || meta?.relay || '',
        freq: meta?.freq || '',
        device: meta?.device || '',
        qth: meta?.qth || '',
        startTime: item.startedAt,
        endTime: lastSeen
      })
    }
  } catch {
    /* ignore */
  }

  // 合并当前内存中由 speakingStore 维护的实时记录（若该设备为主设备）
  const liveRecords = speakingStore.allSpeakingHistories.filter((r) => r.addressId === deviceId)
  for (const r of liveRecords) {
    const lastSeen = r.endTime ?? r.startTime
    if (r.endTime !== null && lastSeen <= cutoff) continue
    const call = r.callsign.trim().toUpperCase()
    if (!call) continue
    const prev = merged.get(call)
    const meta = metaMap[call]
    merged.set(call, {
      call,
      relay: r.serverName || prev?.relay || meta?.relay || '',
      freq: prev?.freq || meta?.freq || '',
      device: prev?.device || meta?.device || '',
      qth: prev?.qth || meta?.qth || '',
      startTime: r.startTime,
      endTime: r.endTime
    })
  }

  // 保留本页已经收到的实时记录
  for (const cur of speakingHistory.value) {
    const prev = merged.get(cur.call)
    merged.set(cur.call, {
      ...prev,
      ...cur,
      relay: cur.relay || prev?.relay || '',
      freq: cur.freq || prev?.freq || '',
      device: cur.device || prev?.device || '',
      qth: cur.qth || prev?.qth || ''
    })
  }

  speakingHistory.value = Array.from(merged.values()).sort((a, b) => b.startTime - a.startTime)
}

function clearHeroSpeakerTimer(): void {
  if (speakerSilenceTimer) {
    clearTimeout(speakerSilenceTimer)
    speakerSilenceTimer = null
  }
}

function onVoiceArrival(params: {
  call: string
  freq?: string
  device?: string
  qth?: string
  wallMs: number
}): void {
  const call = params.call.trim().toUpperCase()
  if (!call) return
  const devId = selectedDeviceId.value
  const now = params.wallMs || Date.now()
  const list = [...speakingHistory.value]

  // 结束其他仍在发言中的记录
  for (const item of list) {
    if (item.call !== call && item.endTime === null) {
      item.endTime = now
    }
  }

  const existingIdx = list.findIndex((item) => item.call === call)
  const existing = existingIdx >= 0 ? list.splice(existingIdx, 1)[0] : null
  const sameActive = Boolean(existing && existing.endTime === null)

  const freq = (params.freq || '').trim() || existing?.freq || ''
  const device = (params.device || '').trim() || existing?.device || ''
  const qth = (params.qth || '').trim() || existing?.qth || ''
  const relay = (deviceInfo.value?.relay || '').trim() || existing?.relay || ''

  const updated: PassportSpeakingRecord = {
    call,
    relay,
    freq,
    device,
    qth,
    startTime: sameActive && existing ? existing.startTime : now,
    endTime: null
  }
  list.unshift(updated)
  speakingHistory.value = list
  if (devId) persistSpeakingHistory(devId, now)

  if (speakerSilenceTimer) clearTimeout(speakerSilenceTimer)
  speakerSilenceTimer = setTimeout(() => {
    speakerSilenceTimer = null
    const endTs = Date.now()
    let changed = false
    speakingHistory.value = speakingHistory.value.map((item) => {
      if (item.call === call && item.endTime === null) {
        changed = true
        return { ...item, endTime: endTs }
      }
      return item
    })
    if (changed && devId && selectedDeviceId.value === devId) {
      persistSpeakingHistory(devId, endTs)
    }
  }, SPEAKER_SILENCE_MS)

  if (rollStarted.value) {
    applyRollRow({ call, freq, device, qth, wallMs: now })
  }
}

// ===== 章册状态（localStorage 本地缓存秒开 + 分批渲染） =====
const STAMPS_LS_PREFIX = 'fmologs_passport_stamps_v1:'
const STAMPS_PAGE_SIZE = 100
const stampsCache = new Map<string, PassportStampItem[]>()
const stampsRefreshedInSession = new Set<string>()
const stamps = ref<PassportStampItem[]>([])
const stampsSectionRef = ref<HTMLElement | null>(null)
const stampHitCountMap = computed(() => {
  const map = new Map<string, number>()
  for (const item of stamps.value) {
    if (item.c) map.set(item.c.trim().toUpperCase(), item.t)
  }
  return map
})
const stampsLoading = ref(false)
const stampsProgress = ref({ current: 0, total: 0 })
const stampSearch = ref('')
const stampSort = ref<StampSortKey>('last')
const visibleStampLimit = ref(STAMPS_PAGE_SIZE)

function loadCachedStamps(deviceId: string): PassportStampItem[] | null {
  if (stampsCache.has(deviceId)) return stampsCache.get(deviceId) || []
  try {
    const raw = localStorage.getItem(`${STAMPS_LS_PREFIX}${deviceId}`)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return null
    stampsCache.set(deviceId, parsed)
    return parsed
  } catch {
    return null
  }
}

function saveCachedStamps(deviceId: string, items: PassportStampItem[]): void {
  stampsCache.set(deviceId, items)
  try {
    localStorage.setItem(`${STAMPS_LS_PREFIX}${deviceId}`, JSON.stringify(items))
  } catch {
    /* ignore storage quota */
  }
}

const filteredStamps = computed(() => {
  const kw = stampSearch.value.trim().toUpperCase()
  const list = kw
    ? stamps.value.filter((item) => item.c.toUpperCase().includes(kw))
    : [...stamps.value]

  return list.sort((a, b) => {
    if (stampSort.value === 'count') return b.t - a.t || b.l - a.l
    if (stampSort.value === 'first') return b.f - a.f
    return b.l - a.l
  })
})

const displayedStamps = computed(() => filteredStamps.value.slice(0, visibleStampLimit.value))
const remainingStampsCount = computed(() =>
  Math.max(0, filteredStamps.value.length - displayedStamps.value.length)
)

function loadMoreStamps(): void {
  visibleStampLimit.value += STAMPS_PAGE_SIZE
}

function showAllStamps(): void {
  visibleStampLimit.value = filteredStamps.value.length
}

function jumpToStamp(call: string): void {
  const normalized = call.trim().toUpperCase()
  if (!normalized) return
  stampSearch.value = normalized
  const stampsPanel = passportLayout.value.find((p) => p.id === 'stamps')
  if (stampsPanel && !stampsPanel.visible) {
    setPanelVisible('stamps', true)
  }
  void nextTick(() => {
    const el = Array.isArray(stampsSectionRef.value)
      ? stampsSectionRef.value[0]
      : stampsSectionRef.value
    el?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
  })
}

watch([stampSearch, stampSort], () => {
  visibleStampLimit.value = STAMPS_PAGE_SIZE
})

const totalAllStampHits = computed(() => stamps.value.reduce((sum, item) => sum + item.t, 0))

// ===== 点名台状态 =====
const rollStarted = ref(false)
const rollZero = ref<number | null>(null)
const rollEndAt = ref<number | null>(null)
const rollRows = ref<RollRow[]>([])
const manualRollCall = ref('')

let unsubEngineSpeaking: (() => void) | null = null
let unsubEngineStation: (() => void) | null = null
let infoRefreshTimer: ReturnType<typeof setInterval> | null = null
let localPollTimer: ReturnType<typeof setTimeout> | null = null
let localSince: number | null = null
let localLastNow: number | null = null
let localOffsets: number[] = []
let localOffsetMs: number | null = null
let localEmptyPolls = 0

const editingCell = ref<{ idx: number; field: EditableField } | null>(null)
const editingValue = ref('')
const cellInputRef = ref<HTMLInputElement[] | HTMLInputElement | null>(null)

const formattedElapsed = computed(() => {
  if (!rollZero.value) return '--:--'
  const end = rollEndAt.value ?? nowTick.value
  const sec = Math.max(0, Math.floor((end - rollZero.value) / 1000))
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const s = sec % 60
  return h > 0 ? `${h}:${pad2(m)}:${pad2(s)}` : `${pad2(m)}:${pad2(s)}`
})

function rollStorageKey(deviceId: string): string {
  return `fmologs_passport_roll_v1:${deviceId}`
}

function saveRollState(): void {
  if (!selectedDeviceId.value) return
  try {
    localStorage.setItem(
      rollStorageKey(selectedDeviceId.value),
      JSON.stringify({
        started: rollStarted.value,
        zero: rollZero.value,
        endAt: rollEndAt.value,
        rows: rollRows.value.map(({ hot: _hot, ...rest }) => rest)
      })
    )
  } catch {
    /* ignore storage quota */
  }
}

function loadRollState(deviceId: string): void {
  editingCell.value = null
  try {
    const raw = localStorage.getItem(rollStorageKey(deviceId))
    if (!raw) {
      rollStarted.value = false
      rollZero.value = null
      rollEndAt.value = null
      rollRows.value = []
      return
    }
    const parsed = JSON.parse(raw)
    rollStarted.value = Boolean(parsed?.started)
    rollZero.value = typeof parsed?.zero === 'number' ? parsed.zero : null
    rollEndAt.value = typeof parsed?.endAt === 'number' ? parsed.endAt : null
    rollRows.value = Array.isArray(parsed?.rows) ? parsed.rows : []
  } catch {
    rollStarted.value = false
    rollZero.value = null
    rollEndAt.value = null
    rollRows.value = []
  }
}

function getSelectedClient(): PassportSourceClient | null {
  const dev = selectedDevice.value
  if (!dev) return null
  return getPooledFmoClient(dev.host, dev.protocol || 'http', 'passport') as PassportSourceClient
}

async function refreshDeviceInfo(showErrorToast = false): Promise<void> {
  const client = getSelectedClient()
  if (!client) {
    deviceInfo.value = null
    resolvedGridAddress.value = ''
    return
  }
  infoLoading.value = true
  try {
    const info = await client.http.getInfo()
    deviceInfo.value = info
    void resolveCurrentGrid(info.grid)
  } catch (err: any) {
    if (showErrorToast) {
      toast.error(err?.message || t('passport.info.disconnected'))
    }
  } finally {
    infoLoading.value = false
  }
}

async function loadStamps(force = false): Promise<void> {
  const dev = selectedDevice.value
  const client = getSelectedClient()
  if (!dev || !client) {
    stamps.value = []
    return
  }
  const cached = loadCachedStamps(dev.id)
  if (cached && cached.length > 0 && stamps.value.length === 0) {
    stamps.value = cached
  }
  if (!force && stampsRefreshedInSession.has(dev.id) && cached) {
    stamps.value = cached
    return
  }
  stampsLoading.value = true
  stampsProgress.value = { current: 0, total: 0 }
  try {
    const res = await client.getAllStamps({
      onProgress: (current, total) => {
        stampsProgress.value = { current, total }
      }
    })
    if (selectedDeviceId.value !== dev.id) return
    saveCachedStamps(dev.id, res.items)
    stampsRefreshedInSession.add(dev.id)
    stamps.value = res.items
  } catch (err: any) {
    if (force || stamps.value.length === 0) {
      toast.error(t('passport.stamps.loadFailed', { reason: err?.message || String(err) }))
    }
  } finally {
    stampsLoading.value = false
  }
}

function applyRollRow(params: {
  call: string
  freq: string
  device: string
  qth: string
  wallMs: number
}): void {
  const existing = rollRows.value.find((item) => item.call === params.call)
  if (!existing) {
    const row: RollRow = {
      call: params.call,
      first: Math.round(params.wallMs),
      last: Math.round(params.wallMs),
      n: 1,
      f: params.freq,
      r: params.device,
      q: params.qth,
      a: '',
      hot: true
    }
    rollRows.value.push(row)
    setTimeout(() => {
      row.hot = false
    }, 2000)
  } else {
    existing.last = Math.round(params.wallMs)
    existing.n += 1
    if (params.freq) existing.f = params.freq
    if (params.device) existing.r = params.device
    if (params.qth) existing.q = params.qth
  }
  saveRollState()
}

const managedByGlobalSpeaking = computed(() =>
  Boolean(selectedDeviceId.value && speakingStore.isAddressConnected(selectedDeviceId.value))
)

function isManagedByGlobalSpeaking(): boolean {
  return managedByGlobalSpeaking.value
}

watch(managedByGlobalSpeaking, (managed) => {
  if (!selectedDeviceId.value) return
  if (managed) {
    stopLocalPolling()
  } else if (!localPollTimer) {
    localEmptyPolls = 0
    void pollLocalStep()
  }
})

function stopLocalPolling(): void {
  if (localPollTimer) {
    clearTimeout(localPollTimer)
    localPollTimer = null
  }
}

function noteLocalOffset(devNow: number, t0: number, t1: number): void {
  const off = Date.now() - (t1 - t0) / 2 - devNow
  localOffsets.push(off)
  if (localOffsets.length > 8) localOffsets.shift()
  const sorted = [...localOffsets].sort((a, b) => a - b)
  localOffsetMs = sorted[Math.floor(sorted.length / 2)] ?? off
}

function scheduleNextLocalPoll(delayMs?: number): void {
  stopLocalPolling()
  if (!selectedDeviceId.value || isManagedByGlobalSpeaking()) return
  const hidden = typeof document !== 'undefined' && document.hidden
  const baseMs =
    delayMs ?? (localEmptyPolls <= 5 ? 1000 : Math.min(5000, 1000 * (localEmptyPolls - 4)))
  const nextMs = hidden ? Math.max(baseMs, 8000) : baseMs
  localPollTimer = setTimeout(() => {
    localPollTimer = null
    void pollLocalStep()
  }, nextMs)
}

async function pollLocalStep(): Promise<void> {
  if (!selectedDeviceId.value || isManagedByGlobalSpeaking()) return
  const client = getSelectedClient()
  if (!client) return
  try {
    if (localSince === null) {
      const t0 = Date.now()
      const base = await client.http.baselineRoll()
      const t1 = Date.now()
      localSince = base.seq
      localLastNow = base.now
      noteLocalOffset(base.now, t0, t1)
      scheduleNextLocalPoll(1000)
      return
    }
    const t0 = Date.now()
    const res = await client.http.getRoll(localSince)
    const t1 = Date.now()

    if (Number.isFinite(res.now)) {
      if (res.seq < localSince || (localLastNow !== null && res.now < localLastNow - 500)) {
        localOffsets = []
        localLastNow = res.now
        localSince = res.seq
      } else {
        localLastNow = res.now
      }
      noteLocalOffset(res.now, t0, t1)
    }

    let gotNew = false
    for (const evt of res.evt as PassportRollEvent[]) {
      if (evt.s <= localSince) continue
      const wallMs = (localOffsetMs ?? Date.now()) + evt.t
      onVoiceArrival({
        call: String(evt.c || ''),
        freq: typeof evt.f === 'string' ? evt.f : '',
        device: typeof evt.r === 'string' ? evt.r : '',
        qth: typeof evt.a === 'string' ? evt.a : '',
        wallMs
      })
      gotNew = true
      if (evt.s > localSince) localSince = evt.s
    }
    if (res.seq > localSince) localSince = res.seq
    localEmptyPolls = gotNew ? 0 : localEmptyPolls + 1
    scheduleNextLocalPoll()
  } catch {
    localEmptyPolls = Math.min(localEmptyPolls + 1, 10)
    scheduleNextLocalPoll(5000)
  }
}

function formatStampDate(unixSec: number): string {
  if (!unixSec || !Number.isFinite(unixSec)) return '--'
  const full = formatTimestampMinute(unixSec)
  return full ? full.split(' ')[0] || '--' : '--'
}

function formatStampTime(unixSec: number): string {
  if (!unixSec || !Number.isFinite(unixSec)) return ''
  const full = formatTimestampMinute(unixSec)
  return full ? full.split(' ')[1] || '' : ''
}

function formatUnixTime(unixSec: number): string {
  if (!unixSec || !Number.isFinite(unixSec)) return '--'
  return formatDateTime(unixSecondsToDate(unixSec))
}

function formatWallTime(ms: number): string {
  if (!ms || !Number.isFinite(ms)) return '--'
  const d = new Date(ms)
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`
}

function escapeCsvCell(val: unknown): string {
  const s = String(val ?? '')
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

async function saveCsvFile(filename: string, content: string): Promise<void> {
  await getBridge().engine.hooks.saveFile(filename, `\ufeff${content}`, 'text/csv;charset=utf-8')
}

async function exportStampsCsv(): Promise<void> {
  if (filteredStamps.value.length === 0) {
    toast.warning(t('passport.stamps.exportEmpty'))
    return
  }
  const header = '序号,呼号,次数,首次时间,最近时间\n'
  const body = filteredStamps.value
    .map((item, idx) =>
      [
        idx + 1,
        escapeCsvCell(item.c),
        item.t,
        escapeCsvCell(formatUnixTime(item.f)),
        escapeCsvCell(formatUnixTime(item.l))
      ].join(',')
    )
    .join('\n')
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '')
  await saveCsvFile(`Passport章册_${stamp}.csv`, header + body)
}

async function exportRollCsv(): Promise<void> {
  if (rollRows.value.length === 0) {
    toast.warning(t('passport.roll.exportEmpty'))
    return
  }
  const header = '序号,呼号,首次到达,语音到达次数,频率MHz,设备,QTH,天线\n'
  const body = rollRows.value
    .map((r, idx) =>
      [
        idx + 1,
        escapeCsvCell(r.call),
        escapeCsvCell(formatDateTime(new Date(r.first))),
        r.n,
        escapeCsvCell(r.f),
        escapeCsvCell(r.r),
        escapeCsvCell(r.q),
        escapeCsvCell(r.a)
      ].join(',')
    )
    .join('\n')
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '')
  await saveCsvFile(`Passport点名_${stamp}.csv`, header + body)
}

async function toggleRoll(): Promise<void> {
  if (rollStarted.value) {
    rollStarted.value = false
    rollEndAt.value = Date.now()
    saveRollState()
    toast.success(t('passport.roll.stoppedToast'))
    return
  }

  if (rollRows.value.length > 0) {
    const confirmed = await confirmDialog.show(
      t('passport.roll.confirmNewRound', { count: rollRows.value.length })
    )
    if (!confirmed) return
  }

  rollRows.value = []
  rollZero.value = Date.now()
  rollEndAt.value = null
  localEmptyPolls = 0
  rollStarted.value = true
  saveRollState()
  toast.success(t('passport.roll.startedToast'))
  if (!isManagedByGlobalSpeaking() && !localPollTimer) {
    void pollLocalStep()
  }
}

async function clearRollRows(): Promise<void> {
  const confirmed = await confirmDialog.show(t('passport.roll.confirmClear'))
  if (!confirmed) return
  rollRows.value = []
  rollZero.value = null
  rollEndAt.value = null
  saveRollState()
}

async function removeRollRow(idx: number): Promise<void> {
  const row = rollRows.value[idx]
  if (!row) return
  const confirmed = await confirmDialog.show(
    t('passport.roll.confirmRemoveRow', { callsign: row.call })
  )
  if (!confirmed) return
  if (editingCell.value?.idx === idx) {
    editingCell.value = null
  }
  rollRows.value.splice(idx, 1)
  saveRollState()
}

function addManualRollCall(): void {
  const call = manualRollCall.value.trim().toUpperCase()
  if (!call) return
  const now = Date.now()
  if (rollZero.value === null) {
    rollZero.value = now
  }
  applyRollRow({ call, freq: '', device: '', qth: '', wallMs: now })
  manualRollCall.value = ''
}

function fieldLabel(field: EditableField): string {
  if (field === 'f') return t('passport.roll.colFreq')
  if (field === 'r') return t('passport.roll.colDevice')
  if (field === 'q') return t('passport.roll.colQth')
  return t('passport.roll.colAntenna')
}

function fieldPlaceholder(field: EditableField): string {
  if (field === 'f') return t('passport.roll.phFreq')
  if (field === 'r') return t('passport.roll.phDevice')
  if (field === 'q') return t('passport.roll.phQth')
  return t('passport.roll.phAntenna')
}

function startCellEdit(idx: number, field: EditableField): void {
  const row = rollRows.value[idx]
  if (!row) return
  editingCell.value = { idx, field }
  editingValue.value = row[field] || ''
  void nextTick(() => {
    const el = Array.isArray(cellInputRef.value) ? cellInputRef.value[0] : cellInputRef.value
    el?.focus()
    el?.select()
  })
}

function commitCellEdit(save: boolean): void {
  const cell = editingCell.value
  if (!cell) return
  editingCell.value = null
  if (save) {
    const row = rollRows.value[cell.idx]
    if (row) {
      row[cell.field] = editingValue.value.trim()
      saveRollState()
    }
  }
}

function handleCellKeydown(e: KeyboardEvent): void {
  if (e.isComposing || e.keyCode === 229) return
  if (e.key === 'Enter') {
    e.preventDefault()
    commitCellEdit(true)
  } else if (e.key === 'Escape') {
    e.preventDefault()
    commitCellEdit(false)
  } else if (e.key === 'Tab') {
    e.preventDefault()
    const current = editingCell.value
    commitCellEdit(true)
    if (!current || rollRows.value.length === 0) return
    const fieldIdx = editableFields.indexOf(current.field)
    if (fieldIdx === -1) return
    const dir = e.shiftKey ? -1 : 1
    let nextFieldIdx = fieldIdx + dir
    let nextRowIdx = current.idx
    if (nextFieldIdx >= editableFields.length) {
      nextFieldIdx = 0
      nextRowIdx += 1
    } else if (nextFieldIdx < 0) {
      nextFieldIdx = editableFields.length - 1
      nextRowIdx -= 1
    }
    const nextField = editableFields[nextFieldIdx]
    if (nextRowIdx >= 0 && nextRowIdx < rollRows.value.length && nextField) {
      startCellEdit(nextRowIdx, nextField)
    }
  }
}

function goSettings(): void {
  void router.push('/settings')
}

function initSelectedDevice(): void {
  if (passportDevices.value.length === 0) {
    selectedDeviceId.value = ''
    return
  }
  const active = settingsStore.activeAddress
  if (active?.sourceType === 'passport') {
    selectedDeviceId.value = active.id
    return
  }
  if (!passportDevices.value.some((d) => d.id === selectedDeviceId.value)) {
    selectedDeviceId.value = passportDevices.value[0]?.id || ''
  }
}

watch(
  passportDevices,
  () => {
    initSelectedDevice()
  },
  { immediate: true }
)

watch(
  selectedDeviceId,
  (id) => {
    passportStations.value = []
    showRelayModal.value = false
    stopLocalPolling()
    clearHeroSpeakerTimer()
    speakingHistory.value = []
    visibleStampLimit.value = STAMPS_PAGE_SIZE
    localSince = null
    localLastNow = null
    localOffsets = []
    localEmptyPolls = 0
    if (!id) {
      deviceInfo.value = null
      resolvedGridAddress.value = ''
      stamps.value = []
      return
    }
    stamps.value = loadCachedStamps(id) || []
    loadRollState(id)
    void hydrateSpeakingHistory(id)
    void refreshDeviceInfo(false)
    void loadStamps(false)
    if (!isManagedByGlobalSpeaking()) {
      void pollLocalStep()
    }
  },
  { immediate: true }
)

onMounted(() => {
  clockTimer = setInterval(() => {
    nowTick.value = Date.now()
  }, 1000)
  historyCleanupTimer = setInterval(() => {
    cleanupExpiredSpeakingHistory()
  }, 60 * 1000)
  infoRefreshTimer = setInterval(() => {
    if (
      selectedDeviceId.value &&
      !infoLoading.value &&
      (typeof document === 'undefined' || document.visibilityState === 'visible')
    ) {
      void refreshDeviceInfo(false)
    }
  }, 60 * 1000)
  unsubEngineSpeaking = getBridge().engine.events.on('realtime:speaking', (ev) => {
    if (!ev.isSpeaking || ev.sourceId !== selectedDeviceId.value) return
    const raw = ev.raw as {
      event?: { f?: string; r?: string; a?: string }
      profile?: { freqMhz?: string; device?: string; qth?: string }
    }
    onVoiceArrival({
      call: ev.callsign,
      freq: raw?.event?.f || raw?.profile?.freqMhz || '',
      device: raw?.event?.r || raw?.profile?.device || '',
      qth: raw?.event?.a || raw?.profile?.qth || '',
      wallMs: ev.timestamp || Date.now()
    })
  })
  unsubEngineStation = getBridge().engine.events.on('realtime:station', (ev) => {
    if (ev.sourceId !== selectedDeviceId.value || !ev.name) return
    if (deviceInfo.value && deviceInfo.value.relay !== ev.name) {
      deviceInfo.value = { ...deviceInfo.value, relay: ev.name }
    }
  })
})

onUnmounted(() => {
  stopLocalPolling()
  clearHeroSpeakerTimer()
  if (clockTimer) {
    clearInterval(clockTimer)
    clockTimer = null
  }
  if (historyCleanupTimer) {
    clearInterval(historyCleanupTimer)
    historyCleanupTimer = null
  }
  if (infoRefreshTimer) {
    clearInterval(infoRefreshTimer)
    infoRefreshTimer = null
  }
  if (unsubEngineSpeaking) {
    unsubEngineSpeaking()
    unsubEngineSpeaking = null
  }
  if (unsubEngineStation) {
    unsubEngineStation()
    unsubEngineStation = null
  }
})
</script>

<style scoped>
.passport-view {
  height: 100%;
  overflow-y: auto;
  padding: 0.75rem 1rem 1.25rem;
  box-sizing: border-box;
  --passport-card-bg-soft: var(--alpha-neutral-12);
  --passport-card-bg-subtle: var(--alpha-neutral-12);
  --passport-card-bg-hover: var(--alpha-black-10);
}

@supports (color: color-mix(in srgb, red 50%, transparent)) {
  .passport-view {
    --passport-card-bg-soft: color-mix(in srgb, var(--text-primary) 5%, transparent);
    --passport-card-bg-subtle: color-mix(in srgb, var(--text-primary) 3%, transparent);
    --passport-card-bg-hover: color-mix(in srgb, var(--text-primary) 7%, transparent);
  }
}

.empty-device-state {
  min-height: 60vh;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.75rem;
  text-align: center;
  color: var(--text-secondary);
}

.empty-device-state h3 {
  margin: 0;
  font-size: 1.05rem;
  color: var(--text-primary);
}

.empty-device-state p {
  margin: 0;
  max-width: 380px;
  font-size: 0.875rem;
  line-height: 1.5;
}

.passport-dashboard {
  max-width: 1120px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

/* ===== 1. 仪表盘风格 Hero 发言面板 ===== */
.dashboard-hero {
  position: relative;
  overflow: hidden;
  border-radius: 10px;
  padding: 0.9rem 1.1rem;
  border: 1px solid var(--border-secondary);
  background: linear-gradient(135deg, var(--bg-card), var(--bg-table-stripe));
  -webkit-user-select: none;
  user-select: none;
}

.dashboard-hero.active {
  background: linear-gradient(135deg, var(--bg-speaking-bar), var(--bg-card));
}

.dashboard-hero::before {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  width: 4px;
  background: var(--text-disabled);
  content: '';
  z-index: 2;
}

.dashboard-hero.active::before {
  background: var(--color-speaking);
}

.hero-watermark {
  position: absolute;
  top: 0;
  right: 0.45rem;
  bottom: 0;
  left: 0.85rem;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  color: var(--text-primary);
  font-size: clamp(3.8rem, 15vw, 8.8rem);
  font-weight: 800;
  line-height: 0.9;
  opacity: 0.045;
  overflow: hidden;
  pointer-events: none;
  text-transform: uppercase;
  white-space: nowrap;
  z-index: 0;
}

.dashboard-hero.active .hero-watermark {
  color: var(--color-speaking);
  opacity: 0.075;
}

.speaker-clock {
  position: absolute;
  top: 0.72rem;
  right: 1.1rem;
  left: 1.1rem;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 0.16rem 0.55rem;
  max-width: 100%;
  color: var(--text-tertiary);
  font-family: 'IntelOneMono', monospace;
  font-size: 0.88rem;
  font-weight: 500;
  line-height: 1.2;
  opacity: 0.86;
  text-align: right;
  z-index: 3;
}

.hero-device-select {
  margin-right: auto;
  padding: 0.2rem 0.5rem;
  border: 1px solid var(--border-light);
  border-radius: 5px;
  background: var(--bg-card);
  color: var(--text-primary);
  font-size: 0.8rem;
  font-family: inherit;
}

.clock-text {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  font-variant-numeric: tabular-nums;
  pointer-events: none;
}

.clock-text time {
  color: var(--text-tertiary);
  white-space: nowrap;
}

.speaker-clock-divider {
  color: var(--text-disabled);
  font-weight: 400;
  opacity: 0.7;
}

.hero-content {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: stretch;
  gap: 1rem;
  padding-top: 1.35rem;
  z-index: 1;
}

.hero-content.without-clock {
  padding-top: 0;
}

.hero-elements-editor {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.4rem;
  padding: 0.55rem 0.65rem;
  border: 1px dashed var(--border-light);
  border-radius: 6px;
  color: var(--text-tertiary);
  font-size: 0.78rem;
}

.hero-elements-editor label {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.28rem;
  min-height: 1.9rem;
  padding: 0.25rem 0.5rem;
  border: 1px solid var(--border-light);
  border-radius: 4px;
  background: var(--bg-table-stripe);
  color: var(--text-secondary);
  cursor: pointer;
}

.hero-elements-editor input {
  width: 0.9rem;
  height: 0.9rem;
  margin: 0;
  accent-color: var(--color-primary);
}

.panel-layout-actions {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  flex-shrink: 0;
}

.panel-layout-actions button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.85rem;
  height: 1.85rem;
  padding: 0;
  border: 1px solid var(--border-light);
  border-radius: 4px;
  background: transparent;
  color: var(--text-tertiary);
  cursor: pointer;
}

.panel-layout-actions button:disabled {
  cursor: default;
  opacity: 0.3;
}

.panel-layout-actions button svg,
.hidden-panels button svg {
  width: 1.05rem;
  height: 1.05rem;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 2;
}

.hidden-panels {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.4rem;
  padding: 0.55rem 0.65rem;
  border: 1px dashed var(--border-light);
  border-radius: 6px;
  color: var(--text-tertiary);
  font-size: 0.78rem;
}

.hidden-panels button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.25rem;
  min-height: 1.9rem;
  padding: 0.25rem 0.5rem;
  border: 1px solid var(--border-light);
  border-radius: 4px;
  background: var(--bg-table-stripe);
  color: var(--text-secondary);
  font-size: 0.78rem;
  cursor: pointer;
}

.dashboard-layout-section {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.35rem;
  margin-top: 1.25rem;
  padding-top: 0.75rem;
}

.dashboard-layout-section-divider {
  width: 100%;
  height: 1px;
  background: linear-gradient(
    90deg,
    transparent 0,
    var(--border-light) 8%,
    var(--border-light) 92%,
    transparent 100%
  );
  opacity: 0.78;
}

.dashboard-layout-drawer,
.dashboard-layout-toolbar {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.55rem;
  min-height: 2rem;
  width: 100%;
}

.dashboard-layout-text-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 2rem;
  padding: 0.22rem 0.2rem;
  border: 0;
  background: transparent;
  color: var(--text-tertiary);
  font-size: 0.82rem;
  font-weight: 500;
  line-height: 1;
  cursor: pointer;
}

.dashboard-layout-text-button.is-primary {
  color: var(--color-primary);
}

@media (hover: hover) and (pointer: fine) {
  .dashboard-layout-text-button:hover {
    color: var(--text-primary);
  }
}

.hero-station {
  display: flex;
  flex-direction: column;
  justify-content: center;
  min-width: 0;
}

.hero-watermark-count {
  margin-left: 0.25em;
  font-size: 0.5em;
  font-weight: 700;
  opacity: 0.85;
}

.speaker-title {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  min-width: 0;
}

.speaker-identity {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 0.45rem;
  min-width: 0;
}

.speaker-callsign {
  color: var(--color-speaking);
  font-size: clamp(2.45rem, 5.8vw, 4.1rem);
  font-weight: 800;
  letter-spacing: 0;
  line-height: 0.95;
  word-break: break-word;
  overflow-wrap: anywhere;
}

.speaker-callsign.idle {
  color: var(--text-secondary);
}

.speaker-contact-count {
  color: var(--text-tertiary);
  font-size: clamp(1rem, 2.2vw, 1.4rem);
  font-weight: 700;
  line-height: 1;
  white-space: nowrap;
}

.speaker-details {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.4rem 0.55rem;
  min-width: 0;
  margin-top: 0.45rem;
  color: var(--text-tertiary);
  font-size: 0.88rem;
}

.detail-tag {
  max-width: 100%;
  padding: 0.08rem 0.42rem;
  border-radius: 4px;
  background: var(--alpha-neutral-12);
  color: var(--text-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.detail-text {
  color: var(--text-tertiary);
}

.hero-metrics {
  display: grid;
  grid-template-columns: auto;
  gap: 0.5rem;
  align-items: stretch;
}

.metric-block {
  display: flex;
  flex-direction: column;
  justify-content: center;
  min-width: 7.2rem;
  padding: 0.55rem 0.7rem;
  border: 1px solid var(--border-light);
  border-radius: 8px;
  background: var(--bg-table-stripe);
}

.metric-block span {
  color: var(--text-tertiary);
  font-size: 0.9rem;
  font-weight: 500;
  line-height: 1.2;
}

.metric-block strong {
  color: var(--color-speaking);
  font-size: 1.35rem;
  font-weight: 800;
  line-height: 1.1;
  margin-top: 0.22rem;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.duration-block {
  min-width: 6.5rem;
  align-items: flex-end;
  padding-right: 0;
  padding-left: 0.6rem;
  border-color: transparent;
  background: transparent;
  text-align: right;
}

.duration-block .idle-duration {
  color: var(--text-secondary);
}

.hero-empty {
  position: relative;
  display: grid;
  place-items: center;
  align-items: center;
  justify-items: center;
  min-height: 6.7rem;
  color: var(--text-secondary);
  text-align: center;
  z-index: 1;
}

.hero-empty strong,
.hero-empty span {
  display: block;
}

.hero-empty strong {
  color: var(--text-primary);
  font-size: 1.12rem;
  font-weight: 500;
}

.hero-empty span {
  margin-top: 0.24rem;
  color: var(--text-tertiary);
  font-size: 0.92rem;
}

/* ===== 2. 简化为两张无标题信息卡（自动宽度单行自适应） ===== */
.station-info-strip {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(11.5rem, 1fr));
  gap: 0.55rem;
}

.station-info-card {
  position: relative;
  display: flex;
  align-items: center;
  width: 100%;
  min-height: 4.5rem;
  padding: 0.75rem 0.9rem;
  border: 1px solid var(--border-light);
  border-radius: 8px;
  background: var(--passport-card-bg-soft);
  color: var(--text-secondary);
  font-family: inherit;
  text-align: left;
  overflow: hidden;
  box-sizing: border-box;
}

.station-info-card-action {
  border-color: var(--component-header-station-hover-border);
  background: var(--component-header-station-bg);
  color: var(--component-header-station-text);
  cursor: pointer;
  transition: filter 0.15s;
}

.station-info-card-action:hover:not(:disabled) {
  filter: brightness(0.97);
}

.station-info-card-action:disabled {
  opacity: 0.65;
  cursor: not-allowed;
}

.station-info-watermark {
  position: absolute;
  right: -0.15rem;
  bottom: -0.35rem;
  width: 3.3rem;
  height: 3.3rem;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.6;
  opacity: 0.08;
  pointer-events: none;
  z-index: 0;
}

.info-card-content {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  min-width: 0;
  width: 100%;
  z-index: 1;
}

.info-main-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.5rem;
}

.info-card-main {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  font-size: 1.12rem;
  font-weight: 700;
  color: var(--text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.info-card-callsign {
  font-size: 1.15rem;
  font-weight: 800;
  letter-spacing: 0;
  line-height: 1.15;
}

.station-info-card-action .info-card-main {
  color: inherit;
}

.relay-arrow {
  font-size: 0.62rem;
  opacity: 0.7;
  flex-shrink: 0;
}

.info-card-sub {
  font-size: 0.84rem;
  color: var(--text-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.info-card-addr {
  font-size: 0.8rem;
  color: var(--text-tertiary);
}

.station-info-card-action .info-card-sub {
  color: inherit;
  opacity: 0.85;
}

.info-inline-action {
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--color-primary);
  font-size: 0.8rem;
  font-weight: 500;
  cursor: pointer;
  flex-shrink: 0;
}

.info-inline-action:disabled {
  opacity: 0.55;
  cursor: default;
}

/* ===== 3 & 4. 两个独立大模块（对齐仪表盘透明面板风格） ===== */
.dashboard-section {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.section-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem;
  flex-wrap: wrap;
  padding: 0.2rem 0.15rem;
}

.section-title {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  margin: 0;
  font-size: 1.05rem;
  font-weight: 600;
  color: var(--text-primary);
}

.section-count {
  font-size: 0.8rem;
  font-weight: 500;
  color: var(--text-tertiary);
}

.section-actions {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  flex-wrap: wrap;
}

/* 搜索和排序独立在记录网格外部 */
.stamps-filter-bar {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.search-box {
  position: relative;
  display: inline-flex;
  align-items: center;
}

.search-input,
.sort-select,
.roll-manual-input {
  padding: 0.4rem 0.65rem;
  border: 1px solid var(--border-light);
  border-radius: 6px;
  background: var(--bg-card);
  color: var(--text-primary);
  font-size: 0.84rem;
}

.search-input {
  width: 200px;
  padding-right: 1.75rem;
}

.search-clear-btn {
  position: absolute;
  right: 0.3rem;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.3rem;
  height: 1.3rem;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--text-tertiary);
  font-size: 1rem;
  line-height: 1;
  cursor: pointer;
}

.search-clear-btn:hover {
  color: var(--text-primary);
  background: var(--bg-table-hover);
}

.stamps-more-bar {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  padding: 0.25rem 0;
}

.roll-manual-form {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
}

.roll-manual-input {
  width: 145px;
  padding: 0.32rem 0.55rem;
  font-size: 0.82rem;
  text-transform: uppercase;
}

.history-row.clickable {
  cursor: pointer;
}

/* ===== 发言历史 & 章册卡片网格（与仪表盘 .history-list / .contact-list 完全一致） ===== */
.contact-list,
.history-list {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(11.5rem, 1fr));
  gap: 0.45rem;
  padding: 0.55rem 0.65rem;
  overflow: visible;
}

.contact-row,
.history-row {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  min-width: 11.5rem;
  min-height: 6.1rem;
  padding: 0.72rem 0.8rem 0.78rem;
  padding-right: 2.65rem;
  border-left: 3px solid transparent;
  border-radius: 6px;
  background: var(--passport-card-bg-soft);
  line-height: 1.35;
  overflow: hidden;
  transition:
    background 0.15s,
    border-color 0.15s;
}

.contact-row {
  border-left: 0;
}

.history-row.active {
  border-left-color: var(--color-speaking);
  background: var(--alpha-success-08);
}

@media (hover: hover) and (pointer: fine) {
  .contact-row:hover,
  .history-row:hover {
    background: var(--passport-card-bg-hover);
  }

  .history-row.active:hover {
    background: var(--alpha-success-08);
  }
}

.contact-index-bg,
.history-index-bg {
  position: absolute;
  right: -0.14rem;
  bottom: -0.3rem;
  color: var(--text-primary);
  font-size: 2.6rem;
  font-weight: 800;
  line-height: 1;
  opacity: 0.065;
  pointer-events: none;
  z-index: 0;
}

.history-row.active .history-index-bg {
  color: var(--color-speaking);
  opacity: 0.095;
}

.contact-name,
.history-name {
  position: relative;
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 0.38rem;
  min-width: 0;
  z-index: 1;
}

.contact-topline,
.history-topline {
  display: flex;
  align-items: center;
  gap: 0.36rem;
  min-width: 0;
}

.contact-topline strong,
.history-topline strong {
  display: block;
  flex: 0 1 auto;
  min-width: 0;
  overflow: hidden;
  color: var(--text-primary);
  font-size: 1.15rem;
  font-weight: 800;
  letter-spacing: 0;
  line-height: 1.15;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.contact-record-count,
.history-topline .contact-count {
  position: absolute;
  top: -0.24rem;
  right: -2.1rem;
  flex-shrink: 0;
  margin-top: 0;
  color: var(--text-tertiary);
  font-size: 1rem;
  font-weight: 700;
  line-height: 1.15;
  white-space: nowrap;
  z-index: 1;
}

.history-topline strong.on,
.history-time-summary.on,
.history-row.active .contact-count {
  color: var(--color-speaking);
}

.history-topline .self-label {
  display: inline-block;
  font-size: 0.9rem;
  font-weight: 700;
  line-height: 1;
}

.history-meta {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.1rem;
  width: 100%;
  min-height: calc(0.78rem * 1.25 * 2 + 0.1rem);
  margin-top: 0;
  font-size: 0.78rem;
  line-height: 1.25;
  overflow: hidden;
}

.history-meta .detail-tag {
  display: block;
  width: 100%;
  max-width: 100%;
  padding: 0;
  background: transparent;
  color: var(--text-secondary);
  font-size: 0.78rem;
  font-weight: 400;
  line-height: 1.25;
}

.history-address {
  display: -webkit-box;
  width: 100%;
  max-width: 100%;
  color: var(--text-tertiary);
  font-size: 0.78rem;
  font-weight: 400;
  line-height: 1.25;
  overflow: hidden;
  text-overflow: ellipsis;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
}

.history-times {
  position: relative;
  display: block;
  width: 100%;
  min-width: 0;
  margin-top: auto;
  white-space: nowrap;
  z-index: 1;
}

.history-time-summary {
  display: block;
  width: 100%;
  overflow: hidden;
  color: var(--text-tertiary);
  font-size: 0.78rem;
  font-weight: 400;
  line-height: 1.25;
  text-overflow: ellipsis;
}

.contact-times-block {
  margin-top: auto;
  font-size: 0.78rem;
  color: var(--text-tertiary);
  line-height: 1.3;
}

.contact-times-block .time-row {
  display: flex;
  align-items: flex-start;
  line-height: 1.35;
}

.contact-times-block .time-key {
  flex-shrink: 0;
}

.contact-times-block .time-val {
  display: flex;
  flex-direction: column;
  font-variant-numeric: tabular-nums;
  min-width: 0;
}

.empty-state {
  display: grid;
  grid-column: 1 / -1;
  place-items: center;
  min-height: 6.8rem;
  padding: 1.1rem;
  border: 1px dashed var(--border-light);
  border-radius: 8px;
  background: var(--passport-card-bg-subtle);
  color: var(--text-tertiary);
  text-align: center;
}

.empty-state-copy strong,
.empty-state-copy span {
  display: block;
}

.empty-state-copy strong {
  color: var(--text-secondary);
  font-size: 0.96rem;
  font-weight: 500;
}

.empty-state-copy span {
  margin-top: 0.16rem;
  color: var(--text-tertiary);
  font-size: 0.86rem;
}

/* ===== 点名台大模块 ===== */
.roll-meta-bar {
  display: flex;
  align-items: center;
  gap: 1rem;
  flex-wrap: wrap;
  padding: 0 0.15rem;
}

.roll-stat {
  display: flex;
  align-items: baseline;
  gap: 0.3rem;
}

.roll-stat-label {
  font-size: 0.78rem;
  color: var(--text-secondary);
}

.roll-stat-val {
  font-size: 1.1rem;
  font-weight: 700;
  color: var(--text-primary);
}

.roll-stat-val.accent {
  color: #ff7a1a;
}

.roll-stat-unit {
  font-size: 0.78rem;
  color: var(--text-secondary);
}

.roll-status-pill {
  font-size: 0.74rem;
  padding: 0.14rem 0.55rem;
  border-radius: 999px;
  background: var(--bg-table-hover);
  color: var(--text-secondary);
  font-weight: 500;
}

.roll-status-pill.running {
  background: rgba(61, 220, 132, 0.18);
  color: #22c55e;
  font-weight: 600;
}

.roll-status-pill.stopped {
  background: rgba(255, 122, 26, 0.16);
  color: #ff7a1a;
}

.inline-tip {
  font-size: 0.78rem;
  color: var(--text-tertiary);
}

.table-wrap {
  width: 100%;
  overflow-x: auto;
  border: 1px solid var(--border-light);
  border-radius: 8px;
  background: var(--bg-card);
}

.data-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.85rem;
}

.data-table th {
  text-align: left;
  padding: 0.55rem 0.75rem;
  background: var(--bg-table-header, var(--bg-container));
  color: var(--text-secondary);
  font-weight: 600;
  font-size: 0.78rem;
  border-bottom: 1px solid var(--border-light);
  white-space: nowrap;
}

.data-table td {
  padding: 0.52rem 0.75rem;
  border-bottom: 1px solid var(--border-light);
  color: var(--text-primary);
  white-space: nowrap;
}

.data-table tbody tr:last-child td {
  border-bottom: none;
}

.data-table tbody tr:hover {
  background: var(--bg-table-hover);
}

.data-table tbody tr.hot,
.m-card.hot {
  background: rgba(255, 122, 26, 0.14);
  transition: background 1.5s ease-out;
}

.data-table th.col-num,
.data-table td.col-num {
  width: 1%;
  text-align: center;
}

.roll-table {
  table-layout: fixed;
  min-width: 720px;
}

.col-w-idx {
  width: 46px;
}

.col-w-call {
  width: 112px;
}

.col-w-first {
  width: 96px;
}

.col-w-freq {
  width: 110px;
}

.col-w-device {
  width: 17%;
}

.col-w-qth {
  width: 24%;
}

.col-w-ant {
  width: 15%;
}

.col-w-cnt {
  width: 82px;
}

.col-w-act {
  width: 38px;
}

.row-del-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  padding: 0;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: var(--text-secondary);
  font-size: 1rem;
  line-height: 1;
  cursor: pointer;
  opacity: 0.55;
  transition:
    opacity 0.15s,
    color 0.15s,
    background 0.15s;
}

.row-del-btn:hover {
  opacity: 1;
  color: var(--color-danger, #ef4444);
  background: rgba(239, 68, 68, 0.1);
}

.callsign-cell {
  font-weight: 700;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

.mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-variant-numeric: tabular-nums;
}

.dim {
  color: var(--text-secondary);
}

.editable-cell {
  position: relative;
  cursor: pointer;
  overflow: hidden;
  text-overflow: ellipsis;
}

.editable-cell:hover {
  background: var(--bg-table-hover);
  box-shadow: inset 0 0 0 1px var(--border-light);
}

.editable-cell.is-editing {
  background: var(--bg-table-hover);
}

.cell-text {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cell-text.is-hidden {
  visibility: hidden;
}

.cell-ph {
  color: var(--text-secondary);
  opacity: 0.55;
}

.cell-input {
  width: 100%;
  min-width: 0;
  padding: 0.2rem 0.4rem;
  border: 1px solid var(--color-primary);
  border-radius: 4px;
  background: var(--bg-container);
  color: var(--text-primary);
  font: inherit;
  outline: none;
  box-sizing: border-box;
}

.cell-input-overlay {
  position: absolute;
  inset: 3px 6px;
  width: calc(100% - 12px);
  height: calc(100% - 6px);
  padding: 0 0.4rem;
}

.mobile-cards {
  display: none;
  flex-direction: column;
  gap: 0.55rem;
}

.m-card {
  border: 1px solid var(--border-light);
  border-radius: 6px;
  padding: 0.6rem 0.75rem;
  background: var(--bg-card);
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.m-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.m-card-title {
  display: flex;
  align-items: center;
  gap: 0.45rem;
}

.m-card-right {
  display: flex;
  align-items: center;
  gap: 0.35rem;
}

.m-time {
  font-size: 0.78rem;
}

.m-lbl {
  font-style: normal;
  font-size: 0.74rem;
  color: var(--text-secondary);
}

.m-roll-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.4rem;
}

.m-roll-field {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  padding: 0.3rem 0.45rem;
  border-radius: 4px;
  background: var(--bg-container);
  border: 1px solid var(--border-light);
  font-size: 0.8rem;
  cursor: pointer;
}

.m-roll-val {
  min-height: 24px;
  display: flex;
  align-items: center;
}

.m-cell-input {
  height: 24px;
  padding: 0 0.35rem;
}

.btn-sm {
  padding: 0.36rem 0.72rem;
  font-size: 0.82rem;
}

.btn-text-danger {
  border: 1px solid transparent;
  background: transparent;
  color: var(--color-danger, #ef4444);
  border-radius: 6px;
  cursor: pointer;
}

@media (max-width: 760px) {
  .passport-view {
    padding: 0.6rem;
  }

  .speaker-clock {
    flex-direction: column;
    align-items: flex-end;
    gap: 0.12rem;
    font-size: 0.78rem;
  }

  .clock-text {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 0.08rem;
  }

  .speaker-clock-divider {
    display: none;
  }

  .hero-content.with-stacked-clock {
    padding-top: 2.35rem;
  }

  .station-info-strip {
    grid-template-columns: repeat(auto-fit, minmax(9.5rem, 1fr));
  }

  .contact-list,
  .history-list {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .contact-row,
  .history-row {
    min-width: 0;
  }

  .desktop-only {
    display: none;
  }

  .mobile-cards {
    display: flex;
  }

  .search-input {
    width: 155px;
  }
}
</style>
