<template>
  <div class="dashboard-view">
    <!-- 未配置 Passport 设备 -->
    <div v-if="passportDevices.length === 0" class="dashboard-unsupported">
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
      <button type="button" class="btn-primary" @click="goSettings">
        {{ t('passport.goSettings') }}
      </button>
    </div>

    <template v-else>
      <!-- ===== 1. Hero 发言面板（与仪表盘一致，支持双击全屏） ===== -->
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
          <span class="hero-watermark-count">x{{ displaySpeakerStampCount }}</span>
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
          <template v-if="showHeroClock">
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
          </template>
        </div>

        <div
          v-if="displaySpeaker"
          class="hero-content"
          :class="{
            'without-clock': !showHeroClock && passportDevices.length <= 1,
            'with-stacked-clock': showStackedSpeakerClock,
            'with-device-select': passportDevices.length > 1
          }"
        >
          <div class="hero-station">
            <div v-if="heroElements.callsign" class="speaker-title">
              <div class="speaker-identity">
                <span class="speaker-callsign" :class="{ idle: !isSpeakerActive }">
                  {{ displaySpeaker.call }}
                </span>
                <span v-if="heroElements['contact-meta']" class="speaker-contact-meta">
                  <span class="speaker-contact-count">x{{ displaySpeakerStampCount }}</span>
                  <button
                    v-if="displaySpeakerStampEntry"
                    type="button"
                    class="speaker-stamp-badge"
                    :class="{
                      idle: !isSpeakerActive,
                      stale: displaySpeakerStampStale,
                      'has-saucer': Boolean(
                        getStampEntryImageUrl(displaySpeaker.call, displaySpeakerStampEntry)
                      )
                    }"
                    :title="displaySpeakerStampEntry.id"
                    @click.stop="openHeroStampPreview"
                    @dblclick.stop
                  >
                    <img
                      v-if="getStampEntryImageUrl(displaySpeaker.call, displaySpeakerStampEntry)"
                      class="speaker-stamp-img"
                      :src="getStampEntryImageUrl(displaySpeaker.call, displaySpeakerStampEntry)!"
                      :alt="displaySpeakerStampEntry.id"
                      decoding="async"
                      @error="markStampImageFailed(displaySpeaker.call)"
                    />
                    <svg v-else class="speaker-stamp-svg" viewBox="0 0 100 100" aria-hidden="true">
                      <component
                        :is="shape.tag"
                        v-for="(shape, sIdx) in getBuiltinPassportStampShapes(
                          displaySpeakerStampEntry.id
                        )"
                        :key="sIdx"
                        v-bind="shape.attrs"
                      />
                      <text
                        v-if="displaySpeakerStampSvg.count"
                        class="stamp-svg-count"
                        v-bind="displaySpeakerStampSvg.countAttrs"
                      >
                        {{ displaySpeakerStampSvg.count }}
                      </text>
                      <text
                        v-if="displaySpeakerStampSvg.call"
                        class="stamp-svg-call"
                        v-bind="displaySpeakerStampSvg.callAttrs"
                      >
                        {{ displaySpeakerStampSvg.call }}
                      </text>
                      <text
                        v-if="displaySpeakerStampSvg.date"
                        class="stamp-svg-date"
                        v-bind="displaySpeakerStampSvg.dateAttrs"
                      >
                        {{ displaySpeakerStampSvg.date }}
                      </text>
                    </svg>
                  </button>
                </span>
              </div>
            </div>

            <div v-if="showSpeakerDetails" class="speaker-details">
              <span
                v-if="heroElements['server-name'] && (displaySpeaker.relay || deviceInfo?.relay)"
                class="detail-tag"
                >{{ displaySpeaker.relay || deviceInfo?.relay }}</span
              >
              <span v-if="heroElements.grid && displaySpeaker.grid" class="speaker-grid">{{
                displaySpeaker.grid
              }}</span>
              <span v-if="heroElements.address && displaySpeakerAddress">{{
                displaySpeakerAddress
              }}</span>
              <span v-if="heroElements.address && displaySpeaker.qth" class="speaker-qth">
                <svg class="inline-meta-icon" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 1 1 16 0Z" />
                  <circle cx="12" cy="10" r="3" />
                </svg>
                <span>{{ displaySpeaker.qth }}</span>
              </span>
              <span v-if="heroElements['server-name'] && displaySpeaker.device">{{
                displaySpeaker.device
              }}</span>
              <span v-if="heroElements['server-name'] && displaySpeaker.freq" class="speaker-freq"
                >{{ displaySpeaker.freq }}&nbsp;MHz</span
              >
            </div>

            <div v-if="heroElements.geo && displaySpeakerGeoText" class="metric-block geo-block">
              <span
                class="geo-icon"
                :style="{ transform: `rotate(${displaySpeakerBearing || 0}deg)` }"
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M12 4 19 20 12 16 5 20 12 4Z" />
                </svg>
              </span>
              <strong>{{ displaySpeakerGeoText }}</strong>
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

        <div
          v-else
          class="hero-empty"
          :class="{
            'with-clock': showHeroClock || passportDevices.length > 1,
            'with-stacked-clock': showStackedSpeakerClock,
            'with-device-select': passportDevices.length > 1
          }"
        >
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

      <!-- ===== 可排序/可隐藏的模块列表（完全对齐仪表盘结构与边框风格） ===== -->
      <template v-for="panel in passportLayout" :key="panel.id">
        <!-- ===== 2. 通联可达信息 ===== -->
        <section v-if="panel.visible && panel.id === 'info-cards'" class="reachability-panel">
          <h3>
            <span>{{ panelLabels['info-cards'] }}</span>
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
                  <path d="M9.4 5.2A10.8 10.8 0 0 1 12 5c6.5 0 10 7 10 7a18.6 18.6 0 0 1-2.1 3.1" />
                  <path d="M6.6 6.6C3.6 8.4 2 12 2 12s3.5 7 10 7a10.7 10.7 0 0 0 5.4-1.4" />
                </svg>
              </button>
            </span>
          </h3>

          <div class="station-info-strip">
            <!-- 卡片 1：当前中继（点击切换信道） -->
            <div class="station-info-item">
              <button
                type="button"
                class="station-info-card station-info-card-action"
                :title="t('passport.info.relay')"
                :disabled="!deviceInfo || relaySwitching"
                @click="openRelayModal"
              >
                <svg
                  class="station-info-watermark station-channel-icon"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path
                    d="M20 13H4c-.55 0-1 .45-1 1v6c0 .55.45 1 1 1h16c.55 0 1-.45 1-1v-6c0-.55-.45-1-1-1zM7 19c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zM20 3H4c-.55 0-1 .45-1 1v6c0 .55.45 1 1 1h16c.55 0 1-.45 1-1V4c0-.55-.45-1-1-1zM7 9c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2z"
                  />
                </svg>
                <div class="station-card-stack">
                  <strong class="station-card-title">
                    <span>{{ deviceInfo?.relay || '--' }}</span>
                  </strong>
                  <span class="station-card-sub">
                    {{ deviceInfo ? `${deviceInfo.online} / ${deviceInfo.peak}` : '--' }}
                  </span>
                </div>
              </button>
            </div>

            <!-- 卡片 2：本机呼号 -->
            <div class="station-info-item">
              <div class="station-info-card" :title="t('passport.info.callsign')">
                <svg class="station-info-watermark" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="m4 7 13-4" />
                  <rect x="3" y="7" width="18" height="14" rx="2" />
                  <circle cx="15.5" cy="14" r="3" />
                  <path d="M7 12h3M7 16h2" />
                </svg>
                <div class="station-card-stack">
                  <strong class="station-card-title">
                    <span>{{ deviceInfo?.call || '--' }}</span>
                  </strong>
                  <span class="station-card-sub">{{
                    deviceInfo?.uid ? `No.${deviceInfo.uid}` : t('passport.info.callsign')
                  }}</span>
                </div>
              </div>
            </div>

            <!-- 卡片 3：本机网格 -->
            <div v-if="deviceInfo?.grid" class="station-info-item">
              <div class="station-info-card" :title="t('passport.info.grid')">
                <svg class="station-info-watermark" viewBox="0 0 24 24" aria-hidden="true">
                  <rect x="3" y="3" width="18" height="18" rx="2" />
                  <path d="M3 9h18M3 15h18M9 3v18M15 3v18" />
                </svg>
                <span>{{ deviceInfo.grid }}</span>
              </div>
            </div>

            <!-- 卡片 4：网格解析地址 -->
            <div v-if="resolvedGridAddress" class="station-info-item">
              <div class="station-info-card" :title="resolvedGridAddress">
                <svg class="station-info-watermark" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M3 6.5 9 4l6 2.5L21 4v13.5L15 20l-6-2.5L3 20Z" />
                  <path d="M9 4v13.5M15 6.5V20" />
                </svg>
                <span>{{ resolvedGridAddress }}</span>
              </div>
            </div>

            <!-- 卡片 5：章册统计 -->
            <div class="station-info-item">
              <div class="station-info-card" :title="t('passport.tabs.stamps')">
                <svg class="station-info-watermark" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                  <circle cx="9" cy="7" r="4" />
                  <path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
                </svg>
                <div class="contact-stats-content">
                  <strong>{{ stamps.length }}/{{ totalAllStampHits }}</strong>
                  <span>{{ t('passport.tabs.stamps') }}</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        <!-- ===== 3. 发言历史（与仪表盘完全一致） ===== -->
        <section v-else-if="panel.visible && panel.id === 'speaking-history'" class="history-panel">
          <h3>
            <span>{{ t('dashboard.panels.speakingHistory') }}</span>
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
                  <path d="M9.4 5.2A10.8 10.8 0 0 1 12 5c6.5 0 10 7 10 7a18.6 18.6 0 0 1-2.1 3.1" />
                  <path d="M6.6 6.6C3.6 8.4 2 12 2 12s3.5 7 10 7a10.7 10.7 0 0 0 5.4-1.4" />
                </svg>
              </button>
            </span>
          </h3>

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
                self: isOwnCallsign(record.call)
              }"
              @click="openStampPreviewByCall(record.call)"
            >
              <span class="history-index-bg" aria-hidden="true">{{ index + 1 }}</span>
              <div class="history-name">
                <div class="history-topline">
                  <strong :class="{ on: record.endTime === null }">{{ record.call }}</strong>
                  <span class="contact-count">
                    <span v-if="isOwnCallsign(record.call)" class="self-label">{{
                      t('dashboard.labels.self')
                    }}</span>
                    <template v-else>x{{ getStampHitCount(record.call) }}</template>
                  </span>
                </div>

                <div class="history-meta">
                  <span v-if="record.relay" class="detail-tag">{{ record.relay }}</span>
                  <div v-if="record.grid || record.freq" class="history-tags-row">
                    <span v-if="record.grid" class="history-grid-tag">{{
                      record.grid.toUpperCase()
                    }}</span>
                    <span v-if="record.freq" class="history-freq-tag"
                      >{{ record.freq }}&nbsp;MHz</span
                    >
                  </div>
                  <div v-if="getGridAddressText(record.grid)" class="history-loc">
                    {{ getGridAddressText(record.grid) }}
                  </div>
                  <div v-if="record.qth || record.device" class="history-qth">
                    <span
                      v-if="record.qth"
                      class="history-qth-part"
                      :class="{ 'has-next': Boolean(record.device) }"
                      ><span class="history-icon-pair"
                        ><svg class="history-meta-icon" viewBox="0 0 24 24" aria-hidden="true">
                          <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 1 1 16 0Z" />
                          <circle cx="12" cy="10" r="3" /></svg
                        >{{ splitFirstChar(record.qth)[0] }}</span
                      >{{ splitFirstChar(record.qth)[1] }}</span
                    ><wbr v-if="record.qth && record.device" /><span
                      v-if="record.device"
                      class="history-device-part"
                      ><span class="history-icon-pair"
                        ><svg class="history-meta-icon" viewBox="0 0 24 24" aria-hidden="true">
                          <rect x="6" y="7" width="12" height="14" rx="2" />
                          <path d="M9 7V3M10 12h4M10 16h4" /></svg
                        >{{ splitFirstChar(record.device)[0] }}</span
                      >{{ splitFirstChar(record.device)[1] }}</span
                    >
                  </div>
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

        <!-- ===== 4. 章册记录（对齐仪表盘今日通联记录面板样式） ===== -->
        <section
          v-else-if="panel.visible && panel.id === 'stamps'"
          ref="stampsSectionRef"
          class="today-contact-panel"
        >
          <h3>
            <span class="panel-heading-main">
              <span>{{ t('passport.tabs.stamps') }}</span>
              <span v-if="stamps.length > 0" class="panel-heading-count">
                {{ filteredStamps.length }} / {{ totalAllStampHits }}
              </span>
            </span>
            <span class="panel-header-right">
              <button
                type="button"
                class="panel-action-btn"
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
                type="button"
                class="panel-action-btn"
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
            </span>
          </h3>

          <div class="stamps-filter-bar">
            <div class="search-box">
              <input
                v-model="stampSearch"
                type="text"
                class="panel-input search-input"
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
            <select v-model="stampSort" class="panel-select">
              <option value="last">{{ t('passport.stamps.sortLast') }}</option>
              <option value="count">{{ t('passport.stamps.sortCount') }}</option>
              <option value="first">{{ t('passport.stamps.sortFirst') }}</option>
            </select>
          </div>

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

            <div
              v-for="item in displayedStamps"
              :key="item.c"
              class="contact-row"
              role="button"
              tabindex="0"
              @click="openStampPreview(item)"
              @keydown.enter.prevent="openStampPreview(item)"
              @keydown.space.prevent="openStampPreview(item)"
            >
              <span
                class="contact-stamp-bg"
                :class="{ 'has-saucer': Boolean(getStampCardImageUrl(item.c)) }"
                aria-hidden="true"
              >
                <img
                  v-if="getStampCardImageUrl(item.c)"
                  class="contact-stamp-img"
                  :src="getStampCardImageUrl(item.c)!"
                  alt=""
                  loading="lazy"
                  decoding="async"
                  @error="markStampImageFailed(item.c)"
                />
                <svg v-else class="contact-stamp-svg" viewBox="0 0 100 100" aria-hidden="true">
                  <component
                    :is="shape.tag"
                    v-for="(shape, sIdx) in getStampCardSvgShapes(item.c)"
                    :key="sIdx"
                    v-bind="shape.attrs"
                  />
                  <text
                    v-if="displayedStampSvgMap.get(item.c)?.count"
                    class="stamp-svg-count"
                    v-bind="displayedStampSvgMap.get(item.c)!.countAttrs"
                  >
                    {{ displayedStampSvgMap.get(item.c)!.count }}
                  </text>
                  <text
                    v-if="displayedStampSvgMap.get(item.c)?.call"
                    class="stamp-svg-call"
                    v-bind="displayedStampSvgMap.get(item.c)!.callAttrs"
                  >
                    {{ displayedStampSvgMap.get(item.c)!.call }}
                  </text>
                  <text
                    v-if="displayedStampSvgMap.get(item.c)?.date"
                    class="stamp-svg-date"
                    v-bind="displayedStampSvgMap.get(item.c)!.dateAttrs"
                  >
                    {{ displayedStampSvgMap.get(item.c)!.date }}
                  </text>
                </svg>
              </span>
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
            <button type="button" class="panel-action-btn" @click="loadMoreStamps">
              {{ t('passport.stamps.loadMore', { count: remainingStampsCount }) }}
            </button>
            <button type="button" class="panel-action-btn" @click="showAllStamps">
              {{ t('passport.stamps.showAll') }}
            </button>
          </div>
        </section>

        <!-- ===== 5. 点名台（对齐仪表盘透明面板与轻量卡片风格） ===== -->
        <section v-else-if="panel.visible && panel.id === 'roll'" class="roll-panel">
          <h3>
            <span class="panel-heading-main">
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
            </span>
            <span class="panel-header-right">
              <button
                type="button"
                class="panel-action-btn"
                :class="{ 'is-primary': !rollStarted }"
                @click="toggleRoll"
              >
                {{ rollStarted ? t('passport.roll.stop') : t('passport.roll.start') }}
              </button>
              <button
                type="button"
                class="panel-action-btn"
                :disabled="rollRows.length === 0"
                @click="exportRollCsv"
              >
                {{ t('passport.roll.exportCsv') }}
              </button>
              <button
                v-if="rollRows.length > 0 && !rollStarted"
                type="button"
                class="panel-action-btn is-danger"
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
            </span>
          </h3>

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
                class="panel-input roll-manual-input"
                :placeholder="t('passport.roll.manualAddPlaceholder')"
              />
              <button type="submit" class="panel-action-btn" :disabled="!manualRollCall.trim()">
                {{ t('passport.roll.manualAddBtn') }}
              </button>
            </form>
            <span class="inline-tip">{{ t('passport.roll.inlineEditTip') }}</span>
          </div>

          <div class="roll-body">
            <template v-if="rollRows.length > 0">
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
                    <col class="col-w-grid" />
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
                      <th>{{ t('passport.roll.colGrid') }}</th>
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
                          mono: field === 'f' || field === 'g',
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
                          v-if="
                            editingCell && editingCell.idx === idx && editingCell.field === field
                          "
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
                          v-if="
                            editingCell && editingCell.idx === idx && editingCell.field === field
                          "
                          ref="cellInputRef"
                          v-model="editingValue"
                          type="text"
                          class="cell-input m-cell-input"
                          :placeholder="fieldPlaceholder(field)"
                          @keydown="handleCellKeydown"
                          @blur="commitCellEdit(true)"
                          @click.stop
                        />
                        <span
                          v-else-if="row[field]"
                          :class="{ mono: field === 'f' || field === 'g' }"
                          >{{ row[field] }}</span
                        >
                        <span v-else class="cell-ph">--</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </template>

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
    </template>

    <!-- Passport 信道切换弹框（复用 StationListModal，挂载到 body 避免受 .content-area 滚动容器影响） -->
    <Teleport to="body">
      <StationListModal
        :visible="showRelayModal"
        :station-list="passportStations"
        :current-station="currentPassportStation"
        :loading="relayListLoading"
        :importing="relaySwitching"
        :allow-import="false"
        :show-pinned-summary="false"
        @close="showRelayModal = false"
        @refresh="loadPassportStations"
        @select="handleSelectRelay"
      />
    </Teleport>

    <!-- 印章放大预览弹框 -->
    <Teleport to="body">
      <Transition name="stamp-preview">
        <div
          v-if="stampPreviewCall"
          class="stamp-preview-overlay"
          role="dialog"
          aria-modal="true"
          @click.self="closeStampPreview"
        >
          <div class="stamp-preview-dialog">
            <button
              type="button"
              class="stamp-preview-close"
              :aria-label="t('common.actions.close')"
              @click="closeStampPreview"
            >
              &times;
            </button>
            <div
              class="stamp-preview-stage"
              :class="{ 'has-saucer': Boolean(getStampCardImageUrl(stampPreviewCall)) }"
            >
              <img
                v-if="getStampCardImageUrl(stampPreviewCall)"
                class="stamp-preview-img"
                :src="getStampCardImageUrl(stampPreviewCall)!"
                :alt="stampPreviewCall"
                decoding="async"
                @error="markStampImageFailed(stampPreviewCall)"
              />
              <svg v-else class="stamp-preview-svg" viewBox="0 0 100 100" aria-hidden="true">
                <component
                  :is="shape.tag"
                  v-for="(shape, sIdx) in getStampCardSvgShapes(stampPreviewCall)"
                  :key="sIdx"
                  v-bind="shape.attrs"
                />
                <text
                  v-if="stampPreviewStampSvg.count"
                  class="stamp-svg-count"
                  v-bind="stampPreviewStampSvg.countAttrs"
                >
                  {{ stampPreviewStampSvg.count }}
                </text>
                <text
                  v-if="stampPreviewStampSvg.call"
                  class="stamp-svg-call"
                  v-bind="stampPreviewStampSvg.callAttrs"
                >
                  {{ stampPreviewStampSvg.call }}
                </text>
                <text
                  v-if="stampPreviewStampSvg.date"
                  class="stamp-svg-date"
                  v-bind="stampPreviewStampSvg.dateAttrs"
                >
                  {{ stampPreviewStampSvg.date }}
                </text>
              </svg>
            </div>
            <strong class="stamp-preview-call">{{ getStampSvgCallText(stampPreviewCall) }}</strong>
          </div>
        </div>
      </Transition>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { normalizePassportCallsign } from '@fmologs/adapter-passport'
import type {
  PassportInfoResponse,
  PassportQsoEvent,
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
import { usePassportStampsStore } from '@/stores/passportStampsStore'
import {
  getBuiltinPassportStampShapes,
  getPassportStampSvgTextLayout,
  isBuiltinPassportStampId,
  type PassportResolvedStampIcon,
  type PassportStampSvgShape,
  type PassportStampSvgTextLayout
} from '@/utils/passportStampIcons'
import { formatDateTime, formatIsoDateTime, unixSecondsToDate } from '@/utils/dateTime'
import { buildCsvContent } from '@/utils/csvExport'
import {
  formatDurationMmSs,
  formatTimeAgo,
  formatTimestampMinute
} from '@/components/home/constants'
import StationListModal from '@/components/home/modals/StationListModal.vue'
import toast from '@/composables/useToast'
import confirmDialog from '@/composables/useConfirm'
import { registerModal, useModalBackHandler } from '@/composables/useModalBackHandler'

const emit = defineEmits(['toggle-dashboard-fullscreen', 'open-channel-list'])

type EditableField = 'f' | 'r' | 'q' | 'g' | 'a'
type StampSortKey = 'last' | 'count' | 'first'
type PassportPanelId = 'info-cards' | 'speaking-history' | 'stamps' | 'roll'
type PassportHeroElementId =
  | 'local-time'
  | 'utc-time'
  | 'watermark'
  | 'callsign'
  | 'contact-meta'
  | 'server-name'
  | 'grid'
  | 'address'
  | 'geo'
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
  'contact-meta': true,
  'server-name': true,
  grid: true,
  address: true,
  geo: true,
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
    const legacyDetails = parsed?.details !== false
    return {
      'local-time': parsed?.['local-time'] !== false,
      'utc-time': parsed?.['utc-time'] !== false,
      watermark: parsed?.watermark !== false,
      callsign: parsed?.callsign !== false,
      'contact-meta': parsed?.['contact-meta'] !== false,
      'server-name':
        parsed?.['server-name'] !== undefined ? parsed['server-name'] !== false : legacyDetails,
      grid: parsed?.grid !== undefined ? parsed.grid !== false : legacyDetails,
      address: parsed?.address !== undefined ? parsed.address !== false : legacyDetails,
      geo: parsed?.geo !== undefined ? parsed.geo !== false : legacyDetails,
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
  g: string
  a: string
  hot?: boolean
}

interface PassportSpeakingRecord {
  call: string
  relay: string
  freq: string
  device: string
  qth: string
  grid?: string
  stampId?: string
  blessing?: string
  startTime: number
  endTime: number | null
}

const editableFields: EditableField[] = ['f', 'r', 'q', 'g', 'a']

const router = useRouter()
const settingsStore = useSettingsStore()
const speakingStore = useSpeakingStatusStore()
const passportStampsStore = usePassportStampsStore()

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
const showSpeakerDetails = computed(() =>
  Boolean(
    heroElements.value['server-name'] || heroElements.value.grid || heroElements.value.address
  )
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
  { id: 'contact-meta', label: t('dashboard.hero.elements.contactMeta') },
  { id: 'server-name', label: t('dashboard.hero.elements.serverName') },
  { id: 'grid', label: t('dashboard.hero.elements.grid') },
  { id: 'address', label: t('dashboard.hero.elements.address') },
  { id: 'geo', label: t('dashboard.hero.elements.geo') },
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
      const root = layoutSectionRef.value?.closest('.dashboard-view') as HTMLElement | null
      if (root?.scrollIntoView) {
        root.scrollIntoView({ block: 'start', behavior: 'smooth' })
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

// ===== Passport 信道列表与印章预览弹框 =====
const showRelayModal = ref(false)
const passportStations = ref<Array<PassportStationItem & { isPinned: boolean }>>([])
const relayListLoading = ref(false)
const relaySwitching = ref(false)
const stampPreviewCall = ref<string | null>(null)
const stampPreviewVisible = computed(() => Boolean(stampPreviewCall.value))

useModalBackHandler([showRelayModal, stampPreviewVisible])
const unregisterRelayModal = registerModal(
  () => showRelayModal.value,
  () => {
    showRelayModal.value = false
  },
  50
)
const unregisterStampPreviewModal = registerModal(
  () => Boolean(stampPreviewCall.value),
  () => {
    closeStampPreview()
  },
  40
)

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
  if (parts.length > 0) return parts.join('-')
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
  const devId = selectedDeviceId.value
  const client = getSelectedClient()
  if (!devId || !client) return
  if (relayListLoading.value && stationsLoadingDeviceId === devId) return
  const seq = ++stationsReqSeq
  stationsLoadingDeviceId = devId
  relayListLoading.value = true
  try {
    const list = await client.stationControl.getAllStations()
    if (isUnmounted || seq !== stationsReqSeq || selectedDeviceId.value !== devId) return
    passportStations.value = list.map((s) => ({ ...s, isPinned: false }))
    const latest = client.getLatestInfo()
    if (latest) {
      deviceInfo.value = latest
      void resolveCurrentGrid(latest.grid)
      void settingsStore.syncPassportDeviceUserInfo(devId, latest)
    }
  } catch (err: any) {
    if (!isUnmounted && seq === stationsReqSeq && selectedDeviceId.value === devId) {
      toast.error(
        err?.message
          ? `${t('realtime.station.refreshListFailed')}: ${err.message}`
          : t('realtime.station.refreshListFailed')
      )
    }
  } finally {
    if (seq === stationsReqSeq) {
      relayListLoading.value = false
      stationsLoadingDeviceId = ''
    }
  }
}

function openRelayModal(): void {
  if (selectedDeviceId.value && selectedDeviceId.value === settingsStore.activeAddressId) {
    emit('open-channel-list')
    return
  }
  showRelayModal.value = true
  if (passportStations.value.length === 0) {
    void loadPassportStations()
  }
}

async function handleSelectRelay(uid: number | string): Promise<void> {
  const devId = selectedDeviceId.value
  const client = getSelectedClient()
  if (!devId || !client || relaySwitching.value) return
  const targetRelayName =
    passportStations.value.find((s) => String(s.uid) === String(uid))?.name || ''
  const seq = ++relaySwitchSeq
  relaySwitching.value = true
  try {
    const res = await client.stationControl.setCurrentStation(uid)
    if (isUnmounted || seq !== relaySwitchSeq || selectedDeviceId.value !== devId) return
    if (res?.ok) {
      showRelayModal.value = false
      if (res.async) {
        setTimeout(() => {
          if (isUnmounted || seq !== relaySwitchSeq || selectedDeviceId.value !== devId) return
          void refreshDeviceInfo(false).then(() => {
            if (
              isUnmounted ||
              seq !== relaySwitchSeq ||
              selectedDeviceId.value !== devId ||
              !targetRelayName ||
              deviceInfo.value?.relay === targetRelayName
            ) {
              return
            }
            setTimeout(() => {
              if (!isUnmounted && seq === relaySwitchSeq && selectedDeviceId.value === devId) {
                void refreshDeviceInfo(false)
              }
            }, 2000)
          })
        }, 2500)
      } else {
        await refreshDeviceInfo(false)
      }
    }
  } catch (err: any) {
    if (!isUnmounted && seq === relaySwitchSeq && selectedDeviceId.value === devId) {
      toast.error(err?.message || t('realtime.station.switchFailed'))
    }
  } finally {
    if (seq === relaySwitchSeq) {
      relaySwitching.value = false
    }
  }
}

// ===== Hero 发言状态与本地发言历史（与 FMO 一致：appData.speakingHistory 持久化 1 小时） =====
const speakingHistory = ref<PassportSpeakingRecord[]>([])
let speakerSilenceTimer: ReturnType<typeof setTimeout> | null = null
const SPEAKER_SILENCE_MS = 5000

const ownCallsign = computed(() => (deviceInfo.value?.call || '').trim().toUpperCase())
function isOwnCallsign(call: string): boolean {
  const own = ownCallsign.value
  const target = call.trim().toUpperCase()
  if (!own || !target) return false
  if (target === own) return true
  const ownBare = normalizePassportCallsign(own)
  const targetBare = normalizePassportCallsign(target)
  return Boolean(ownBare && targetBare && ownBare === targetBare)
}

function getStampHitCount(callsign?: string | null): number {
  const raw = String(callsign || '')
    .trim()
    .toUpperCase()
  if (!raw) return 0
  const direct = stampHitCountMap.value.get(raw)
  if (direct !== undefined) return direct
  const bare = normalizePassportCallsign(raw)
  return bare ? stampHitCountMap.value.get(bare) || 0 : 0
}

const displaySpeaker = computed<PassportSpeakingRecord | null>(
  () => speakingHistory.value[0] || null
)

const displaySpeakerStampCount = computed(() => getStampHitCount(displaySpeaker.value?.call))

const isSpeakerActive = computed(() =>
  Boolean(displaySpeaker.value && displaySpeaker.value.endTime === null)
)

const speakerDurationText = computed(() => {
  const sp = displaySpeaker.value
  if (!sp) return '00:00'
  const end = sp.endTime ?? nowTick.value
  return formatDurationMmSs(Math.max(0, end - sp.startTime))
})

function gridToLatLng(grid?: string | null): { lat: number; lng: number } | null {
  const raw = String(grid || '')
    .trim()
    .toUpperCase()
  if (raw.length < 4) return null
  const clean = raw.length >= 6 ? raw.slice(0, 6) : raw.slice(0, 4)
  if (!/^[A-R]{2}\d{2}([A-X]{2})?$/.test(clean)) return null
  let lng = (clean.charCodeAt(0) - 65) * 20 - 180
  let lat = (clean.charCodeAt(1) - 65) * 10 - 90
  lng += parseInt(clean[2], 10) * 2
  lat += parseInt(clean[3], 10) * 1
  if (clean.length >= 6) {
    lng += ((clean.charCodeAt(4) - 65) * 5) / 60
    lat += ((clean.charCodeAt(5) - 65) * 2.5) / 60
    lng += 2.5 / 60
    lat += 1.25 / 60
  } else {
    lng += 1
    lat += 0.5
  }
  return { lat, lng }
}

function haversineDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371
  const dLat = ((lat2 - lat1) * Math.PI) / 180
  const dLon = ((lon2 - lon1) * Math.PI) / 180
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

function calcBearing(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const dLon = ((lon2 - lon1) * Math.PI) / 180
  const y = Math.sin(dLon) * Math.cos((lat2 * Math.PI) / 180)
  const x =
    Math.cos((lat1 * Math.PI) / 180) * Math.sin((lat2 * Math.PI) / 180) -
    Math.sin((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.cos(dLon)
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360
}

function bearingToDirection(bearing: number): string {
  const dirs: Array<[number, string]> = [
    [22.5, t('dashboard.directions.n')],
    [67.5, t('dashboard.directions.ne')],
    [112.5, t('dashboard.directions.e')],
    [157.5, t('dashboard.directions.se')],
    [202.5, t('dashboard.directions.s')],
    [247.5, t('dashboard.directions.sw')],
    [292.5, t('dashboard.directions.w')],
    [337.5, t('dashboard.directions.nw')],
    [360, t('dashboard.directions.n')]
  ]
  for (const [limit, label] of dirs) {
    if (bearing < limit) return label
  }
  return t('dashboard.directions.n')
}

const myDeviceCoords = computed(() => gridToLatLng(deviceInfo.value?.grid))
const speakerGridAddressMap = ref<Record<string, string>>({})
const gridAddressInFlight = new Set<string>()

async function ensureGridAddress(grid?: string | null): Promise<void> {
  const key = String(grid || '')
    .trim()
    .toUpperCase()
  if (!key || key in speakerGridAddressMap.value || gridAddressInFlight.has(key)) return
  gridAddressInFlight.add(key)
  try {
    const addr = await gridToAddress(key)
    const formatted = formatGridAddress(addr)
    speakerGridAddressMap.value = {
      ...speakerGridAddressMap.value,
      [key]: formatted
    }
  } catch {
    /* ignore */
  } finally {
    gridAddressInFlight.delete(key)
  }
}

function getGridAddressText(grid?: string | null): string {
  const key = String(grid || '')
    .trim()
    .toUpperCase()
  if (!key) return ''
  return speakerGridAddressMap.value[key] || ''
}

function splitFirstChar(text?: string | null): [string, string] {
  const chars = Array.from(String(text || '').trim())
  return [chars[0] || '', chars.slice(1).join('')]
}

const displaySpeakerAddress = computed(() => getGridAddressText(displaySpeaker.value?.grid))

function getGridDistanceText(grid?: string | null): string {
  const mine = myDeviceCoords.value
  if (!mine) return ''
  const target = gridToLatLng(grid)
  if (!target) return ''
  const dist = haversineDistance(mine.lat, mine.lng, target.lat, target.lng)
  if (!Number.isFinite(dist)) return ''
  if (dist < 1) return `${Math.round(dist * 1000)}m`
  return `${dist.toFixed(1)}km`
}

const displaySpeakerDistance = computed(() => getGridDistanceText(displaySpeaker.value?.grid))

const displaySpeakerBearing = computed<number | null>(() => {
  const mine = myDeviceCoords.value
  if (!mine) return null
  const target = gridToLatLng(displaySpeaker.value?.grid)
  if (!target) return null
  const bearing = calcBearing(mine.lat, mine.lng, target.lat, target.lng)
  return Number.isFinite(bearing) ? bearing : null
})

const displaySpeakerGeoText = computed(() => {
  if (displaySpeakerBearing.value === null || !displaySpeakerDistance.value) return ''
  const deg = displaySpeakerBearing.value
  return `${bearingToDirection(deg)} ${Math.round(deg)}° ${displaySpeakerDistance.value}`
})

watch(
  speakingHistory,
  (list) => {
    for (const item of list) {
      if (item.grid) {
        void ensureGridAddress(item.grid)
      }
    }
  },
  { immediate: true }
)

function loadSpeakingMetaMap(deviceId: string): Record<
  string,
  {
    freq?: string
    device?: string
    qth?: string
    grid?: string
    relay?: string
    stampId?: string
    blessing?: string
  }
> {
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
    const map: Record<
      string,
      {
        freq?: string
        device?: string
        qth?: string
        grid?: string
        relay?: string
        stampId?: string
        blessing?: string
      }
    > = {}
    for (const r of list) {
      if (r.freq || r.device || r.qth || r.grid || r.relay || r.stampId || r.blessing) {
        map[r.call] = {
          freq: r.freq || undefined,
          device: r.device || undefined,
          qth: r.qth || undefined,
          grid: r.grid || undefined,
          relay: r.relay || undefined,
          stampId: r.stampId || undefined,
          blessing: r.blessing || undefined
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
    hydrateSeq++
    speakingHistory.value = []
    return
  }
  const seq = ++hydrateSeq
  const cutoff = Date.now() - SPEAKING_HISTORY_TTL_MS
  const metaMap = loadSpeakingMetaMap(deviceId)
  const merged = new Map<string, PassportSpeakingRecord>()

  try {
    const items = await getBridge().appData.speakingHistory.load(deviceId)
    if (isUnmounted || seq !== hydrateSeq || selectedDeviceId.value !== deviceId) return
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
        grid: meta?.grid || '',
        stampId: meta?.stampId || '',
        blessing: meta?.blessing || '',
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
      grid: r.grid || prev?.grid || meta?.grid || '',
      stampId: prev?.stampId || meta?.stampId || '',
      blessing: prev?.blessing || meta?.blessing || '',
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
      qth: cur.qth || prev?.qth || '',
      grid: cur.grid || prev?.grid || '',
      stampId: cur.stampId || prev?.stampId || '',
      blessing: cur.blessing || prev?.blessing || ''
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
  grid?: string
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
  const grid = (params.grid || '').trim() || existing?.grid || ''
  const relay = (deviceInfo.value?.relay || '').trim() || existing?.relay || ''

  const updated: PassportSpeakingRecord = {
    call,
    relay,
    freq,
    device,
    qth,
    grid,
    stampId: existing?.stampId || getStampStyleEntry(call)?.id || '',
    blessing: existing?.blessing || '',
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
    applyRollRow({ call, freq, device, qth, grid, wallMs: now })
  }
}

function onStampArrival(params: {
  call: string
  stampId?: string
  blessing?: string
  source?: 'engine' | 'local'
  wallMs?: number
}): void {
  const call = normalizePassportCallsign(params.call)
  const devId = selectedDeviceId.value
  if (!call || !devId) return
  const stampId = (params.stampId || '').trim().toUpperCase()
  const blessing = (params.blessing || '').trim()

  if (stampId) {
    const eventMs = Number(params.wallMs)
    const stampMs = Number.isFinite(eventMs) && eventMs > 0 ? eventMs : Date.now()
    const recentKey = `${devId}:${call}`
    const prevMs = recentStampMsByCall.value[recentKey] || 0
    if (stampMs > prevMs) {
      recentStampMsByCall.value = {
        ...recentStampMsByCall.value,
        [recentKey]: stampMs
      }
    }
    // 无论设备是否由全局发言托管，都直接写入本地印章样式，避免事件顺序竞态导致样式丢失
    passportStampsStore.recordStampStyle(devId, call, stampId)
    const imgKey = normalizeStampImgKey(call)
    if (imgKey && failedStampImgCalls.value.has(imgKey)) {
      const next = new Set(failedStampImgCalls.value)
      next.delete(imgKey)
      failedStampImgCalls.value = next
    }
  }

  if (stampId || blessing) {
    let changed = false
    speakingHistory.value = speakingHistory.value.map((item) => {
      if (normalizePassportCallsign(item.call) !== call) return item
      const nextStampId = stampId || item.stampId || ''
      const nextBlessing = blessing || item.blessing || ''
      if (nextStampId === (item.stampId || '') && nextBlessing === (item.blessing || '')) {
        return item
      }
      changed = true
      return {
        ...item,
        stampId: nextStampId,
        blessing: nextBlessing
      }
    })
    if (changed) {
      saveSpeakingMetaMap(devId, speakingHistory.value)
    }
  }

  if (params.source === 'local' || !isManagedByGlobalSpeaking()) {
    scheduleLocalStampsRefresh(devId)
  }
}

// ===== 章册状态（共享 passportStampsStore：localStorage 缓存秒开 + 分批渲染） =====
const STAMPS_PAGE_SIZE = 100
const stampsSectionRef = ref<HTMLElement | null>(null)
const stamps = computed<PassportStampItem[]>(() =>
  passportStampsStore.getStamps(selectedDeviceId.value)
)
const stampHitCountMap = computed<Map<string, number>>(() =>
  passportStampsStore.getHitCountMap(selectedDeviceId.value)
)
const stampsLoading = computed<boolean>(() => passportStampsStore.isLoading(selectedDeviceId.value))
const stampsProgress = computed(() => passportStampsStore.getProgress(selectedDeviceId.value))
const stampSearch = ref('')
const stampSort = ref<StampSortKey>('last')
const visibleStampLimit = ref(STAMPS_PAGE_SIZE)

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

const stampStyleMap = computed(() => passportStampsStore.getStampStyleMap(selectedDeviceId.value))

/**
 * 发言区域（Hero）印章优先取章册记录对应的印章样式（stampStyleMap），
 * 章册尚无声部样式时再回退到设备事件携带的 stampId。
 */
function getStampStyleEntry(callsign: string): PassportResolvedStampIcon | undefined {
  const rawKey = String(callsign || '')
    .trim()
    .toUpperCase()
  const normalized = normalizePassportCallsign(rawKey)
  return (
    (normalized ? stampStyleMap.value[normalized] : undefined) ||
    (rawKey ? stampStyleMap.value[rawKey] : undefined)
  )
}

function getSpeakingStampEntry(
  record: Pick<PassportSpeakingRecord, 'call' | 'stampId'> | null | undefined
): { id: string; img?: string } | null {
  if (!record?.call) return null
  const entry = getStampStyleEntry(record.call)
  if (entry?.id) {
    return entry
  }
  if (record.stampId) {
    return { id: record.stampId }
  }
  return null
}

const displaySpeakerStampEntry = computed(() => getSpeakingStampEntry(displaySpeaker.value))
const failedStampImgCalls = ref<Set<string>>(new Set())
const recentStampMsByCall = ref<Record<string, number>>({})

function normalizeContactTimestampMs(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0
  return value > 1e12 ? value : value * 1000
}

const stampLastContactMap = computed(() => {
  const map = new Map<string, number>()
  for (const item of stamps.value) {
    const call = normalizePassportCallsign(String(item.c || ''))
    const lastMs = normalizeContactTimestampMs(Number(item.l || item.f || 0))
    if (!call || !lastMs) continue
    const prev = map.get(call) || 0
    if (lastMs > prev) map.set(call, lastMs)
  }
  const devId = selectedDeviceId.value
  if (devId) {
    const prefix = `${devId}:`
    for (const [key, ms] of Object.entries(recentStampMsByCall.value)) {
      if (!key.startsWith(prefix)) continue
      const call = key.slice(prefix.length)
      const prev = map.get(call) || 0
      if (ms > prev) map.set(call, ms)
    }
  }
  return map
})

const displaySpeakerStampStale = computed(() => {
  const call = normalizePassportCallsign(String(displaySpeaker.value?.call || ''))
  if (!call) return true
  const lastMs = stampLastContactMap.value.get(call)
  if (!lastMs) return true
  // 依赖 nowTick，跨天后自动刷新置灰状态
  const now = new Date(nowTick.value)
  const last = new Date(lastMs)
  return (
    last.getFullYear() !== now.getFullYear() ||
    last.getMonth() !== now.getMonth() ||
    last.getDate() !== now.getDate()
  )
})

function openStampPreviewByCall(callsign: string): void {
  const call = String(callsign || '')
    .trim()
    .toUpperCase()
  if (!call) return
  const devId = selectedDeviceId.value
  const speakingMatch = speakingHistory.value.find(
    (item) => normalizePassportCallsign(item.call) === normalizePassportCallsign(call)
  )
  const existingStyle = getStampStyleEntry(call)
  if (devId && speakingMatch?.stampId && (!existingStyle || existingStyle.source !== 'device')) {
    passportStampsStore.recordStampStyle(devId, call, speakingMatch.stampId)
  }
  stampPreviewCall.value = call
}

function openStampPreview(item: PassportStampItem): void {
  openStampPreviewByCall(item.c)
}

function openHeroStampPreview(): void {
  const call = displaySpeaker.value?.call
  if (!call) return
  openStampPreviewByCall(call)
}

function closeStampPreview(): void {
  stampPreviewCall.value = null
}

function handleStampPreviewKeydown(e: KeyboardEvent): void {
  if (e.key === 'Escape' && stampPreviewCall.value) {
    closeStampPreview()
  }
}

watch(stampPreviewCall, (val, _prev, onCleanup) => {
  if (!val) return
  window.addEventListener('keydown', handleStampPreviewKeydown)
  onCleanup(() => {
    window.removeEventListener('keydown', handleStampPreviewKeydown)
  })
})

function normalizeStampImgKey(callsign: string): string {
  const raw = String(callsign || '')
    .trim()
    .toUpperCase()
  if (!raw) return ''
  return normalizePassportCallsign(raw) || raw
}

function markStampImageFailed(callsign: string): void {
  const key = normalizeStampImgKey(callsign)
  if (!key || failedStampImgCalls.value.has(key)) return
  const next = new Set(failedStampImgCalls.value)
  next.add(key)
  failedStampImgCalls.value = next
}

function getStampEntryImageUrl(
  callsign: string,
  entry: { id: string; img?: string } | null | undefined
): string | null {
  const key = normalizeStampImgKey(callsign)
  if (!key || failedStampImgCalls.value.has(key)) return null
  if (!entry?.id || isBuiltinPassportStampId(entry.id)) return null
  return passportStampsStore.getCachedStampImageUrl(entry.id)
}

function getStampCardImageUrl(callsign: string): string | null {
  const key = String(callsign || '')
    .trim()
    .toUpperCase()
  if (!key) return null
  return getStampEntryImageUrl(key, getStampStyleEntry(key))
}

function getStampCardSvgShapes(callsign: string): PassportStampSvgShape[] {
  const entry = getStampStyleEntry(callsign)
  return getBuiltinPassportStampShapes(entry?.id)
}

function getStampCardStyleId(callsign: string): string | undefined {
  return getStampStyleEntry(callsign)?.id
}

function getStampLastContactMs(callsign?: string | null): number {
  const call = normalizePassportCallsign(String(callsign || ''))
  if (!call) return 0
  return stampLastContactMap.value.get(call) || 0
}

function getStampSvgCallText(callsign: string): string {
  return getPassportStampSvgTextLayout({ callsign }).call
}

const displaySpeakerStampSvg = computed<PassportStampSvgTextLayout>(() =>
  getPassportStampSvgTextLayout({
    callsign: displaySpeaker.value?.call,
    count: displaySpeakerStampCount.value,
    timestamp: getStampLastContactMs(displaySpeaker.value?.call),
    stampId: displaySpeakerStampEntry.value?.id
  })
)

const stampPreviewStampSvg = computed<PassportStampSvgTextLayout>(() =>
  getPassportStampSvgTextLayout({
    callsign: stampPreviewCall.value,
    count: getStampHitCount(stampPreviewCall.value),
    timestamp: getStampLastContactMs(stampPreviewCall.value),
    stampId: stampPreviewCall.value ? getStampCardStyleId(stampPreviewCall.value) : undefined
  })
)

const displayedStampSvgMap = computed(() => {
  const map = new Map<string, PassportStampSvgTextLayout>()
  for (const item of displayedStamps.value) {
    map.set(
      item.c,
      getPassportStampSvgTextLayout({
        callsign: item.c,
        count: item.t,
        timestamp: item.l || item.f,
        stampId: getStampCardStyleId(item.c)
      })
    )
  }
  return map
})

watch(
  [
    selectedDeviceId,
    displayedStamps,
    displaySpeaker,
    stampPreviewCall,
    stampsLoading,
    () => passportStampsStore.shouldUseCloudStyleFallback(selectedDeviceId.value)
  ],
  ([devId, list, speaker, previewCall, loading, useCloudFallback]) => {
    if (!devId || loading || !useCloudFallback) return
    const callsigns = list.map((item) => item.c)
    if (speaker?.call) {
      callsigns.push(speaker.call)
    }
    if (previewCall) {
      callsigns.push(previewCall)
    }
    if (callsigns.length > 0) {
      void passportStampsStore.ensureStampStylesForCallsigns(devId, callsigns)
    }
  },
  { immediate: true }
)

watch(
  [displaySpeakerStampEntry, displayedStamps, stampStyleMap, stampPreviewCall],
  ([heroEntry, list, _styleMap, previewCall]) => {
    const entries: Array<{ id: string; img?: string }> = []
    if (heroEntry?.id) {
      entries.push(heroEntry)
    }
    for (const item of list) {
      const entry = getStampStyleEntry(item.c)
      if (entry?.id) {
        entries.push(entry)
      }
    }
    if (previewCall) {
      const previewEntry = getStampStyleEntry(previewCall)
      if (previewEntry?.id) {
        entries.push(previewEntry)
      }
    }
    if (entries.length > 0) {
      void passportStampsStore.ensureStampImagesCached(entries)
    }
  },
  { immediate: true }
)

watch(selectedDeviceId, () => {
  failedStampImgCalls.value = new Set()
})

function loadMoreStamps(): void {
  visibleStampLimit.value += STAMPS_PAGE_SIZE
}

function showAllStamps(): void {
  visibleStampLimit.value = filteredStamps.value.length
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
let unsubEngineStamp: (() => void) | null = null
let unsubEngineStation: (() => void) | null = null
let infoRefreshTimer: ReturnType<typeof setInterval> | null = null
let localStampRefreshTimer: ReturnType<typeof setTimeout> | null = null
let localPollTimer: ReturnType<typeof setTimeout> | null = null

function clearLocalStampRefreshTimer(): void {
  if (localStampRefreshTimer) {
    clearTimeout(localStampRefreshTimer)
    localStampRefreshTimer = null
  }
}

function scheduleLocalStampsRefresh(devId: string): void {
  clearLocalStampRefreshTimer()
  localStampRefreshTimer = setTimeout(() => {
    localStampRefreshTimer = null
    if (!isUnmounted && selectedDeviceId.value === devId) {
      void passportStampsStore.loadStamps(devId, { force: true, silent: true })
    }
  }, 1500)
}
let localSince: number | null = null
let localLastNow: number | null = null
let localQsoSince: number | null = null
let localQsoLastNow: number | null = null
let localQsoSupported = true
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
    rollRows.value = Array.isArray(parsed?.rows)
      ? parsed.rows.map((r: Partial<RollRow>) => ({
          call: String(r?.call || ''),
          first: Number(r?.first || 0),
          last: Number(r?.last || 0),
          n: Number(r?.n || 0),
          f: typeof r?.f === 'string' ? r.f : '',
          r: typeof r?.r === 'string' ? r.r : '',
          q: typeof r?.q === 'string' ? r.q : '',
          g: typeof r?.g === 'string' ? r.g : '',
          a: typeof r?.a === 'string' ? r.a : ''
        }))
      : []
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

let isUnmounted = false
let localPollGen = 0
let localPollInFlight = false
let infoReqSeq = 0
let stationsReqSeq = 0
let stationsLoadingDeviceId = ''
let relaySwitchSeq = 0
let hydrateSeq = 0

async function refreshDeviceInfo(showErrorToast = false): Promise<void> {
  const devId = selectedDeviceId.value
  const client = getSelectedClient()
  if (!devId || !client) {
    infoReqSeq++
    infoLoading.value = false
    deviceInfo.value = null
    resolvedGridAddress.value = ''
    return
  }
  const seq = ++infoReqSeq
  infoLoading.value = true
  try {
    const info = await client.http.getInfo()
    if (isUnmounted || seq !== infoReqSeq || selectedDeviceId.value !== devId) return
    deviceInfo.value = info
    void resolveCurrentGrid(info.grid)
    void settingsStore.syncPassportDeviceUserInfo(devId, info)
  } catch (err: any) {
    if (showErrorToast && !isUnmounted && seq === infoReqSeq && selectedDeviceId.value === devId) {
      toast.error(err?.message || t('passport.info.disconnected'))
    }
  } finally {
    if (seq === infoReqSeq) {
      infoLoading.value = false
    }
  }
}

async function loadStamps(force = false): Promise<void> {
  const devId = selectedDeviceId.value
  if (!devId) return
  if (force) {
    failedStampImgCalls.value = new Set()
  }
  try {
    await passportStampsStore.loadStamps(devId, { force, silent: false })
  } catch (err: any) {
    if (!isUnmounted && selectedDeviceId.value === devId && (force || stamps.value.length === 0)) {
      toast.error(t('passport.stamps.loadFailed', { reason: err?.message || String(err) }))
    }
  }
}

function applyRollRow(params: {
  call: string
  freq: string
  device: string
  qth: string
  grid?: string
  wallMs: number
}): void {
  const grid = (params.grid || '').trim().toUpperCase()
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
      g: grid,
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
    if (!existing.f && params.freq) existing.f = params.freq
    if (!existing.r && params.device) existing.r = params.device
    if (!existing.q && params.qth) existing.q = params.qth
    if (!existing.g && grid) existing.g = grid
  }
  saveRollState()
}

const managedByGlobalSpeaking = computed(() =>
  Boolean(selectedDeviceId.value && speakingStore.isAddressManaged(selectedDeviceId.value))
)

function isManagedByGlobalSpeaking(): boolean {
  return managedByGlobalSpeaking.value
}

watch(managedByGlobalSpeaking, (managed) => {
  if (!selectedDeviceId.value) return
  if (managed) {
    stopLocalPolling()
  } else if (!localPollTimer && !localPollInFlight) {
    localEmptyPolls = 0
    void pollLocalStep()
  }
})

function stopLocalPolling(): void {
  localPollGen += 1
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
  if (isUnmounted || !selectedDeviceId.value || isManagedByGlobalSpeaking()) return
  const gen = localPollGen
  const hidden = typeof document !== 'undefined' && document.hidden
  const baseMs =
    delayMs ?? (localEmptyPolls <= 5 ? 1000 : Math.min(5000, 1000 * (localEmptyPolls - 4)))
  const nextMs = hidden ? Math.max(baseMs, 8000) : baseMs
  localPollTimer = setTimeout(() => {
    localPollTimer = null
    if (isUnmounted || gen !== localPollGen) return
    void pollLocalStep()
  }, nextMs)
}

async function pollLocalQsoStep(
  client: PassportSourceClient,
  devId: string,
  gen: number
): Promise<boolean> {
  if (!localQsoSupported || isUnmounted || gen !== localPollGen || selectedDeviceId.value !== devId)
    return false
  try {
    const querySince = localQsoSince ?? 0
    const res = await client.http.getQso(querySince)
    if (isUnmounted || gen !== localPollGen || selectedDeviceId.value !== devId) return false

    if (Number.isFinite(res.now)) {
      if (
        (localQsoSince !== null && res.seq < localQsoSince) ||
        (localQsoLastNow !== null && res.now < localQsoLastNow - 500)
      ) {
        localQsoLastNow = res.now
        localQsoSince = res.seq
      } else {
        localQsoLastNow = res.now
      }
    }

    let gotNewQso = false
    for (const evt of res.evt as PassportQsoEvent[]) {
      if (localQsoSince !== null && evt.s <= localQsoSince) continue
      const wallMs =
        localOffsetMs !== null && Number.isFinite(evt.t) ? localOffsetMs + evt.t : Date.now()
      onStampArrival({
        call: String(evt.c || ''),
        stampId: typeof evt.st === 'string' ? evt.st : '',
        blessing: typeof evt.b === 'string' ? evt.b : '',
        source: 'local',
        wallMs
      })
      gotNewQso = true
      if (localQsoSince === null || evt.s > localQsoSince) {
        localQsoSince = evt.s
      }
    }
    if (localQsoSince === null || res.seq > localQsoSince) {
      localQsoSince = res.seq
    }
    return gotNewQso
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    if (msg.includes('HTTP 404')) {
      localQsoSupported = false
    }
    return false
  }
}

async function pollLocalStep(): Promise<void> {
  const devId = selectedDeviceId.value
  if (isUnmounted || !devId || isManagedByGlobalSpeaking() || localPollInFlight) return
  const client = getSelectedClient()
  if (!client) return
  const gen = localPollGen
  localPollInFlight = true
  try {
    if (localSince === null) {
      const t0 = Date.now()
      const base = await client.http.baselineRoll()
      if (isUnmounted || gen !== localPollGen || selectedDeviceId.value !== devId) return
      const t1 = Date.now()
      localSince = base.seq
      localLastNow = base.now
      noteLocalOffset(base.now, t0, t1)
      try {
        const qsoBase = await client.http.baselineQso()
        if (isUnmounted || gen !== localPollGen || selectedDeviceId.value !== devId) return
        localQsoSince = qsoBase.seq
        localQsoLastNow = Number.isFinite(qsoBase.now) ? qsoBase.now : null
      } catch (err) {
        if (isUnmounted || gen !== localPollGen || selectedDeviceId.value !== devId) return
        const msg = err instanceof Error ? err.message : String(err)
        if (msg.includes('HTTP 404')) {
          localQsoSupported = false
        }
      }
      scheduleNextLocalPoll(1000)
      return
    }
    const t0 = Date.now()
    const res = await client.http.getRoll(localSince)
    if (isUnmounted || gen !== localPollGen || selectedDeviceId.value !== devId) return
    const t1 = Date.now()

    if (Number.isFinite(res.now)) {
      if (res.seq < localSince || (localLastNow !== null && res.now < localLastNow - 500)) {
        localOffsets = []
        localOffsetMs = null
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
      const wallMs =
        localOffsetMs !== null && Number.isFinite(evt.t) ? localOffsetMs + evt.t : Date.now()
      onVoiceArrival({
        call: String(evt.c || ''),
        freq: typeof evt.f === 'string' ? evt.f : '',
        device: typeof evt.r === 'string' ? evt.r : '',
        qth: typeof evt.a === 'string' ? evt.a : '',
        grid: typeof evt.g === 'string' ? evt.g : '',
        wallMs
      })
      gotNew = true
      if (evt.s > localSince) localSince = evt.s
    }
    if (res.seq > localSince) localSince = res.seq
    const gotNewQso = localQsoSupported ? await pollLocalQsoStep(client, devId, gen) : false
    localEmptyPolls = gotNew || gotNewQso ? 0 : localEmptyPolls + 1
    scheduleNextLocalPoll()
  } catch {
    if (isUnmounted || gen !== localPollGen || selectedDeviceId.value !== devId) return
    localEmptyPolls = Math.min(localEmptyPolls + 1, 10)
    scheduleNextLocalPoll(5000)
  } finally {
    localPollInFlight = false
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

async function saveCsvFile(filename: string, content: string): Promise<void> {
  try {
    const res = (await getBridge().engine.hooks.saveFile(
      filename,
      `\ufeff${content}`,
      'text/csv;charset=utf-8'
    )) as { displayPath?: string } | undefined
    if (res?.displayPath) {
      toast.success(t('common.app.savedToPath', { path: res.displayPath }))
    }
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err)
    toast.error(t('common.app.exportFailed', { reason }))
  }
}

async function exportStampsCsv(): Promise<void> {
  if (filteredStamps.value.length === 0) {
    toast.warning(t('passport.stamps.exportEmpty'))
    return
  }
  const headers = [
    t('passport.stamps.colIndex'),
    t('passport.stamps.colCallsign'),
    t('passport.stamps.colCount'),
    t('passport.stamps.colFirst'),
    t('passport.stamps.colLast')
  ]
  const rows = filteredStamps.value.map((item, idx) => [
    idx + 1,
    item.c,
    item.t,
    formatUnixTime(item.f),
    formatUnixTime(item.l)
  ])
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '')
  await saveCsvFile(`passport-stamps_${stamp}.csv`, buildCsvContent(headers, rows))
}

async function exportRollCsv(): Promise<void> {
  if (rollRows.value.length === 0) {
    toast.warning(t('passport.roll.exportEmpty'))
    return
  }
  const headers = [
    t('passport.roll.colIndex'),
    t('passport.roll.colCallsign'),
    t('passport.roll.colFirst'),
    t('passport.roll.colCount'),
    t('passport.roll.colFreq'),
    t('passport.roll.colDevice'),
    t('passport.roll.colQth'),
    t('passport.roll.colGrid'),
    t('passport.roll.colAntenna')
  ]
  const rows = rollRows.value.map((r, idx) => [
    idx + 1,
    r.call,
    r.first > 0 ? formatDateTime(new Date(r.first)) : '',
    r.n,
    r.f,
    r.r,
    r.q,
    r.g,
    r.a
  ])
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '')
  await saveCsvFile(`passport-roll_${stamp}.csv`, buildCsvContent(headers, rows))
}

async function toggleRoll(): Promise<void> {
  if (rollStarted.value) {
    rollStarted.value = false
    rollEndAt.value = Date.now()
    saveRollState()
    toast.success(t('passport.roll.stoppedToast'))
    return
  }

  const devId = selectedDeviceId.value
  if (rollRows.value.length > 0) {
    const confirmed = await confirmDialog.show(
      t('passport.roll.confirmNewRound', { count: rollRows.value.length })
    )
    if (!confirmed || isUnmounted || selectedDeviceId.value !== devId) return
  }

  rollRows.value = []
  rollZero.value = Date.now()
  rollEndAt.value = null
  localEmptyPolls = 0
  rollStarted.value = true
  saveRollState()
  toast.success(t('passport.roll.startedToast'))
  if (!isManagedByGlobalSpeaking() && !localPollTimer && !localPollInFlight) {
    void pollLocalStep()
  }
}

async function clearRollRows(): Promise<void> {
  const devId = selectedDeviceId.value
  const confirmed = await confirmDialog.show(t('passport.roll.confirmClear'))
  if (!confirmed || isUnmounted || selectedDeviceId.value !== devId) return
  rollRows.value = []
  rollZero.value = null
  rollEndAt.value = null
  saveRollState()
}

async function removeRollRow(idx: number): Promise<void> {
  const row = rollRows.value[idx]
  if (!row) return
  const devId = selectedDeviceId.value
  const targetCall = row.call
  const confirmed = await confirmDialog.show(
    t('passport.roll.confirmRemoveRow', { callsign: targetCall })
  )
  if (!confirmed || isUnmounted || selectedDeviceId.value !== devId) return
  const targetIdx = rollRows.value.findIndex((item) => item.call === targetCall)
  if (targetIdx === -1) return
  if (editingCell.value) {
    if (editingCell.value.idx === targetIdx) {
      editingCell.value = null
    } else if (editingCell.value.idx > targetIdx) {
      editingCell.value = { ...editingCell.value, idx: editingCell.value.idx - 1 }
    }
  }
  rollRows.value.splice(targetIdx, 1)
  saveRollState()
}

function addManualRollCall(): void {
  const call = manualRollCall.value.trim().toUpperCase()
  if (!call) return
  const now = Date.now()
  applyRollRow({ call, freq: '', device: '', qth: '', grid: '', wallMs: now })
  manualRollCall.value = ''
}

function fieldLabel(field: EditableField): string {
  if (field === 'f') return t('passport.roll.colFreq')
  if (field === 'r') return t('passport.roll.colDevice')
  if (field === 'q') return t('passport.roll.colQth')
  if (field === 'g') return t('passport.roll.colGrid')
  return t('passport.roll.colAntenna')
}

function fieldPlaceholder(field: EditableField): string {
  if (field === 'f') return t('passport.roll.phFreq')
  if (field === 'r') return t('passport.roll.phDevice')
  if (field === 'q') return t('passport.roll.phQth')
  if (field === 'g') return t('passport.roll.phGrid')
  return t('passport.roll.phAntenna')
}

function startCellEdit(idx: number, field: EditableField): void {
  const row = rollRows.value[idx]
  if (!row) return
  editingCell.value = { idx, field }
  editingValue.value = row[field] || ''
  void nextTick(() => {
    const list = Array.isArray(cellInputRef.value) ? cellInputRef.value : [cellInputRef.value]
    const el = list.find((item) => item && item.offsetParent !== null) || list[0]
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

watch(
  () => settingsStore.activeAddressId,
  (activeId) => {
    const activePassport = passportDevices.value.find((d) => d.id === activeId)
    if (activePassport) {
      selectedDeviceId.value = activePassport.id
    }
  },
  { immediate: true }
)

watch(
  passportDevices,
  (list) => {
    if (list.length === 0) {
      selectedDeviceId.value = ''
      return
    }
    if (!list.some((d) => d.id === selectedDeviceId.value)) {
      const active = list.find((d) => d.id === settingsStore.activeAddressId)
      selectedDeviceId.value = active?.id || list[0]?.id || ''
    }
  },
  { immediate: true }
)

watch(
  selectedDeviceId,
  (id) => {
    infoReqSeq++
    stationsReqSeq++
    stationsLoadingDeviceId = ''
    relaySwitchSeq++
    hydrateSeq++
    infoLoading.value = false
    relayListLoading.value = false
    relaySwitching.value = false
    deviceInfo.value = null
    resolvedGridAddress.value = ''
    passportStations.value = []
    showRelayModal.value = false
    stampPreviewCall.value = null
    stopLocalPolling()
    clearLocalStampRefreshTimer()
    clearHeroSpeakerTimer()
    speakingHistory.value = []
    visibleStampLimit.value = STAMPS_PAGE_SIZE
    localSince = null
    localLastNow = null
    localQsoSince = null
    localQsoLastNow = null
    localQsoSupported = true
    localOffsets = []
    localOffsetMs = null
    localEmptyPolls = 0
    if (!id) {
      return
    }
    passportStampsStore.hydrateFromCache(id)
    loadRollState(id)
    void hydrateSpeakingHistory(id)
    const cachedInfo = getSelectedClient()?.getLatestInfo()
    if (cachedInfo) {
      deviceInfo.value = cachedInfo
      void resolveCurrentGrid(cachedInfo.grid)
      void settingsStore.syncPassportDeviceUserInfo(id, cachedInfo)
    }
    if (!cachedInfo || !isManagedByGlobalSpeaking()) {
      void refreshDeviceInfo(false)
    }
    void loadStamps(false)
    if (!isManagedByGlobalSpeaking() && !localPollInFlight) {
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
  infoRefreshTimer = setInterval(
    () => {
      if (
        selectedDeviceId.value &&
        !infoLoading.value &&
        (typeof document === 'undefined' || document.visibilityState === 'visible')
      ) {
        if (isManagedByGlobalSpeaking()) {
          const latest = getSelectedClient()?.getLatestInfo()
          if (latest) {
            deviceInfo.value = latest
            void resolveCurrentGrid(latest.grid)
            void settingsStore.syncPassportDeviceUserInfo(selectedDeviceId.value, latest)
          }
        } else {
          void refreshDeviceInfo(false)
        }
      }
    },
    5 * 60 * 1000
  )
  unsubEngineSpeaking = getBridge().engine.events.on('realtime:speaking', (ev) => {
    if (!ev.isSpeaking || ev.sourceId !== selectedDeviceId.value) return
    const raw = ev.raw as {
      event?: { f?: string; r?: string; a?: string; g?: string }
      profile?: { freqMhz?: string; device?: string; qth?: string; grid?: string }
    }
    onVoiceArrival({
      call: ev.callsign,
      freq: raw?.event?.f || raw?.profile?.freqMhz || '',
      device: raw?.event?.r || raw?.profile?.device || '',
      qth: raw?.event?.a || raw?.profile?.qth || '',
      grid: raw?.event?.g || raw?.profile?.grid || ev.grid || '',
      wallMs: ev.timestamp || Date.now()
    })
  })
  unsubEngineStamp = getBridge().engine.events.on('realtime:stamp', (ev) => {
    if (ev.sourceId !== selectedDeviceId.value || !ev.callsign) return
    onStampArrival({
      call: ev.callsign,
      stampId: ev.stampId,
      blessing: ev.blessing,
      source: 'engine',
      wallMs: ev.timestamp
    })
  })
  unsubEngineStation = getBridge().engine.events.on('realtime:station', (ev) => {
    if (ev.sourceId !== selectedDeviceId.value || !ev.name) return
    if (!deviceInfo.value) {
      void refreshDeviceInfo(false)
      return
    }
    if (deviceInfo.value.relay !== ev.name) {
      deviceInfo.value = { ...deviceInfo.value, relay: ev.name }
      void refreshDeviceInfo(false)
    }
  })
})

onUnmounted(() => {
  isUnmounted = true
  unregisterRelayModal()
  unregisterStampPreviewModal()
  stopLocalPolling()
  clearLocalStampRefreshTimer()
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
  if (unsubEngineStamp) {
    unsubEngineStamp()
    unsubEngineStamp = null
  }
  if (unsubEngineStation) {
    unsubEngineStation()
    unsubEngineStation = null
  }
})
</script>

<style scoped>
.dashboard-view {
  display: flex;
  flex: 0 0 auto;
  flex-direction: column;
  gap: 0.75rem;
  min-height: 0;
  width: 100%;
  --dashboard-card-bg-soft: var(--alpha-neutral-12);
  --dashboard-card-bg-subtle: var(--alpha-neutral-12);
  --dashboard-card-bg-hover: var(--alpha-black-10);
  --dashboard-action-bg: var(--bg-card);
  --dashboard-self-speaking-bg: var(--alpha-success-08);
  --dashboard-speaking-shadow: var(--alpha-success-25);
}

.dashboard-view,
.stamp-preview-overlay {
  --stamp-saucer-bg: #0f1720;
  --stamp-saucer-shadow: 0 3px 12px rgba(0, 0, 0, 0.24);
}

.dashboard-unsupported {
  min-height: 60vh;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.75rem;
  padding: 2rem;
  text-align: center;
  color: var(--text-secondary);
}

.dashboard-unsupported h3 {
  margin: 0;
  font-size: 1.05rem;
  color: var(--text-primary);
}

.dashboard-unsupported p {
  margin: 0;
  max-width: 380px;
  font-size: 0.875rem;
  line-height: 1.5;
}

.btn-primary {
  padding: 0.5rem 1rem;
  font-size: 0.9rem;
  background: var(--color-primary);
  color: var(--text-white);
  border: none;
  border-radius: 4px;
  cursor: pointer;
}

@media (hover: hover) and (pointer: fine) {
  .btn-primary:hover {
    background: var(--color-primary-hover);
  }
}

.btn-primary:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

@supports (color: color-mix(in srgb, red 50%, transparent)) {
  .dashboard-view {
    --dashboard-card-bg-soft: color-mix(in srgb, var(--text-primary) 5%, transparent);
    --dashboard-card-bg-subtle: color-mix(in srgb, var(--text-primary) 3%, transparent);
    --dashboard-card-bg-hover: color-mix(in srgb, var(--text-primary) 7%, transparent);
    --dashboard-action-bg: color-mix(in srgb, var(--bg-card) 88%, transparent);
    --dashboard-self-speaking-bg: color-mix(in srgb, var(--color-speaking) 10%, transparent);
    --dashboard-speaking-shadow: color-mix(in srgb, var(--color-speaking) 32%, transparent);
  }
}

.dashboard-hero,
.reachability-panel,
.today-contact-panel,
.history-panel,
.roll-panel {
  flex-shrink: 0;
  border-radius: 10px;
}

.reachability-panel,
.today-contact-panel,
.history-panel,
.roll-panel {
  background: transparent;
  overflow: visible;
}

/* ===== 1. Hero 发言面板 ===== */
.dashboard-hero {
  position: relative;
  overflow: hidden;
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
  right: auto;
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
  font-size: 6rem;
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

.hero-watermark-count {
  margin-left: 0.28em;
  text-transform: none;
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
  pointer-events: none;
  text-align: right;
  z-index: 3;
}

.hero-device-select {
  margin-right: auto;
  padding: 0.18rem 0.48rem;
  border: 1px solid var(--border-light);
  border-radius: 4px;
  background: var(--bg-card);
  color: var(--text-primary);
  font-family: inherit;
  font-size: 0.78rem;
  pointer-events: auto;
}

.hero-device-select:focus {
  outline: none;
}

.speaker-clock time {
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

.hero-station {
  display: flex;
  flex-direction: column;
  justify-content: center;
  min-width: 0;
}

.speaker-title {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  min-width: 0;
}

.speaker-identity {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.5rem;
  min-width: 0;
}

.speaker-callsign {
  color: var(--color-speaking);
  font-size: 3.2rem;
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

.speaker-contact-meta {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  white-space: nowrap;
}

.speaker-contact-count {
  color: var(--text-tertiary);
  font-size: 3.2rem;
  font-size: clamp(2.45rem, 5.8vw, 4.1rem);
  font-weight: 800;
  line-height: 0.95;
  white-space: nowrap;
}

.speaker-stamp-badge {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: clamp(2.35rem, 5.4vw, 3.85rem);
  height: clamp(2.35rem, 5.4vw, 3.85rem);
  padding: 0;
  border: 0;
  background: transparent;
  flex-shrink: 0;
  cursor: pointer;
  user-select: none;
  transition:
    opacity 0.2s ease,
    transform 0.16s ease;
}

.speaker-stamp-badge.has-saucer::before {
  position: absolute;
  top: 50%;
  left: 50%;
  width: 90%;
  height: 90%;
  border-radius: 999px;
  background: var(--stamp-saucer-bg);
  box-shadow: var(--stamp-saucer-shadow);
  content: '';
  transform: translate(-50%, -50%);
  z-index: 0;
}

.speaker-stamp-badge:hover {
  transform: scale(1.06);
}

.speaker-stamp-badge.idle {
  opacity: 0.78;
}

.speaker-stamp-badge.stale {
  filter: grayscale(1);
  opacity: 0.42;
}

.speaker-stamp-badge.stale:hover {
  opacity: 0.58;
}

.speaker-stamp-img {
  position: relative;
  width: 100%;
  height: 100%;
  object-fit: contain;
  z-index: 1;
}

.speaker-stamp-svg {
  position: relative;
  width: 92%;
  height: 92%;
  color: #ff7a1a;
  z-index: 1;
}

.stamp-svg-count,
.stamp-svg-call,
.stamp-svg-date {
  fill: currentColor;
  stroke: none;
  font-family: var(--font-mono);
  letter-spacing: 0;
  pointer-events: none;
  user-select: none;
}

.stamp-svg-count,
.stamp-svg-call {
  font-size: 13.5px;
  font-weight: 700;
}

.stamp-svg-date {
  font-size: 9px;
  font-weight: 600;
}

.speaker-details,
.history-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.4rem 0.55rem;
  min-width: 0;
  color: var(--text-tertiary);
  font-size: 0.88rem;
}

.speaker-details {
  margin-top: 0.45rem;
}

.speaker-grid {
  text-transform: uppercase;
}

.speaker-freq {
  white-space: nowrap;
}

.speaker-qth {
  display: inline-flex;
  align-items: center;
  gap: 0.22rem;
}

.inline-meta-icon {
  width: 0.88em;
  height: 0.88em;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
  opacity: 0.78;
  flex-shrink: 0;
}

.hero-station .geo-block {
  margin-top: 0.55rem;
}

.geo-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.45rem;
  height: 1.45rem;
  border: 2px solid var(--text-disabled);
  border-radius: 50%;
  background: var(--alpha-neutral-12);
  color: var(--text-tertiary);
  transform-origin: center;
  flex-shrink: 0;
}

.geo-icon svg {
  display: block;
  width: 1.12rem;
  height: 1.12rem;
  fill: currentColor;
  transform: translateY(-0.08rem);
}

.dashboard-hero.active .geo-icon {
  border-color: var(--color-speaking);
  background: var(--alpha-success-12);
  color: var(--color-speaking);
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
}

.geo-block {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: flex-start;
  align-self: flex-start;
  column-gap: 0.45rem;
  width: 100%;
  min-width: 0;
  padding: 0;
  border: 0;
  background: transparent;
  text-align: left;
}

.geo-block strong {
  display: block;
  min-width: 0;
  margin-top: 0;
  color: var(--text-tertiary);
  font-size: 1.02rem;
  font-weight: 700;
}

.dashboard-hero.active .geo-block strong {
  color: var(--color-speaking);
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

.duration-block strong {
  font-size: 1.65rem;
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

.hero-empty.with-clock {
  padding-top: 1.6rem;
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

/* ===== 2. 通联可达信息卡（完全对齐仪表盘 .station-info-*） ===== */
.station-info-strip {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(11.5rem, 1fr));
  gap: 0.45rem;
  padding: 0.55rem 0.65rem;
}

.station-info-item {
  min-width: 11.5rem;
}

.station-info-card {
  position: relative;
  display: flex;
  align-items: center;
  width: 100%;
  min-height: 4.5rem;
  padding: 0.7rem 0.75rem;
  border: 1px solid var(--border-light);
  border-radius: 6px;
  background: var(--dashboard-card-bg-soft);
  color: var(--text-secondary);
  font-family: inherit;
  text-align: left;
  overflow: hidden;
  box-sizing: border-box;
}

.station-info-card .station-info-watermark {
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
  opacity: 0.075;
  pointer-events: none;
  z-index: 0;
}

.station-info-card .station-channel-icon {
  fill: currentColor;
  stroke: none;
}

.station-info-card-action {
  border-color: var(--component-header-station-hover-border);
  background: var(--component-header-station-bg);
  color: var(--component-header-station-text);
  cursor: pointer;
}

.station-info-card-action:disabled {
  cursor: default;
  opacity: 0.65;
}

@media (hover: hover) and (pointer: fine) {
  .station-info-card-action:not(:disabled):hover {
    border-color: var(--component-header-station-hover-border);
    background: var(--component-header-station-hover-bg);
    color: var(--component-header-station-text);
  }
}

.station-info-card > span {
  position: relative;
  display: -webkit-box;
  min-width: 0;
  padding-right: 1.6rem;
  overflow: hidden;
  font-size: 0.88rem;
  font-weight: 600;
  line-height: 1.25;
  word-break: break-word;
  overflow-wrap: anywhere;
  text-overflow: ellipsis;
  white-space: pre-line;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  z-index: 1;
}

.station-card-stack {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 0.22rem;
  width: 100%;
  min-width: 0;
  padding-right: 1.6rem;
  line-height: 1.2;
  z-index: 1;
}

.station-card-title {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  max-width: 100%;
  font-size: 0.92rem;
  font-weight: 700;
  color: var(--text-primary);
}

.station-info-card-action .station-card-title {
  color: inherit;
}

.station-card-title > span:first-child {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.station-card-sub {
  color: var(--text-tertiary);
  font-size: 0.8rem;
  font-variant-numeric: tabular-nums;
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.station-info-card-action .station-card-sub {
  color: inherit;
  opacity: 0.82;
}

.contact-stats-content {
  position: relative;
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding-right: 1.6rem;
  line-height: 1.2;
  z-index: 1;
}

.contact-stats-content strong {
  color: var(--text-primary);
  font-size: 1rem;
  font-variant-numeric: tabular-nums;
  font-weight: 800;
}

.contact-stats-content span {
  margin-top: 0.2rem;
  color: var(--text-secondary);
  font-size: 0.86rem;
  font-variant-numeric: tabular-nums;
  font-weight: 600;
}

/* ===== 面板标题栏（完全对齐仪表盘 h3） ===== */
.reachability-panel h3,
.today-contact-panel h3,
.history-panel h3,
.roll-panel h3 {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 0.4rem;
  flex-shrink: 0;
  margin: 0;
  padding: 0.8rem 1rem;
  color: var(--text-primary);
  font-size: 1.05rem;
  font-weight: 600;
  letter-spacing: 0;
}

.panel-heading-main {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  min-width: 0;
}

.panel-heading-count {
  color: var(--text-tertiary);
  font-size: 0.82rem;
  font-variant-numeric: tabular-nums;
  font-weight: 500;
}

.panel-header-right {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.35rem;
  flex-shrink: 0;
}

.panel-action-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 1.9rem;
  padding: 0.25rem 0.58rem;
  border: 1px solid var(--border-light);
  border-radius: 4px;
  background: var(--bg-table-stripe);
  color: var(--text-secondary);
  font-family: inherit;
  font-size: 0.78rem;
  font-weight: 500;
  line-height: 1.2;
  white-space: nowrap;
  cursor: pointer;
  transition:
    border-color 0.15s,
    color 0.15s,
    background 0.15s;
}

.panel-action-btn.is-primary {
  border-color: var(--color-primary);
  background: var(--color-primary);
  color: var(--color-white);
}

.panel-action-btn.is-danger {
  color: var(--brand-danger-strong);
}

.panel-action-btn:disabled {
  cursor: default;
  opacity: 0.45;
}

@media (hover: hover) and (pointer: fine) {
  .panel-action-btn:not(:disabled):hover {
    border-color: var(--border-secondary);
    color: var(--text-primary);
  }

  .panel-action-btn.is-primary:not(:disabled):hover {
    border-color: var(--brand-primary-hover);
    background: var(--brand-primary-hover);
    color: var(--color-white);
  }

  .panel-action-btn.is-danger:not(:disabled):hover {
    border-color: var(--brand-danger);
    color: var(--brand-danger-hover);
  }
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
  width: 1.9rem;
  height: 1.9rem;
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

.hidden-panels button svg,
.panel-layout-actions button svg {
  width: 1.12rem;
  height: 1.12rem;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 2;
}

/* ===== 空状态（完全对齐仪表盘） ===== */
.empty-state {
  display: grid;
  grid-column: 1 / -1;
  place-items: center;
  align-items: center;
  justify-items: center;
  min-height: 6.8rem;
  padding: 1.1rem;
  border: 1px dashed var(--border-light);
  border-radius: 8px;
  background: var(--dashboard-card-bg-subtle);
  color: var(--text-tertiary);
  text-align: center;
}

.empty-state-copy {
  min-width: 0;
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

/* ===== 3 & 4. 发言历史 & 章册卡片网格（完全对齐仪表盘 .history-list / .contact-list） ===== */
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
  border-left: 3px solid transparent;
  border-radius: 6px;
  background: var(--dashboard-card-bg-soft);
  cursor: pointer;
  line-height: 1.35;
  overflow: hidden;
  transition:
    background 0.15s,
    border-color 0.15s;
}

.contact-row {
  border-left: 0;
  cursor: pointer;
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

.contact-stamp-bg {
  position: absolute;
  right: 0.36rem;
  bottom: 0.24rem;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 3.1rem;
  height: 3.1rem;
  opacity: 0.66;
  pointer-events: none;
  user-select: none;
  z-index: 0;
  transition:
    opacity 0.18s ease,
    transform 0.18s ease;
}

.contact-stamp-bg.has-saucer::before {
  position: absolute;
  top: 50%;
  left: 50%;
  width: 2.8rem;
  height: 2.8rem;
  border-radius: 999px;
  background: var(--stamp-saucer-bg);
  box-shadow: var(--stamp-saucer-shadow);
  content: '';
  transform: translate(-50%, -50%);
  z-index: 0;
}

.contact-stamp-img {
  position: relative;
  width: 100%;
  height: 100%;
  object-fit: contain;
  z-index: 1;
}

.contact-stamp-svg {
  position: relative;
  width: 90%;
  height: 90%;
  color: #ff7a1a;
  z-index: 1;
}

@media (hover: hover) and (pointer: fine) {
  .contact-row:hover {
    background: var(--dashboard-card-bg-hover);
  }

  .contact-row:hover .contact-stamp-bg {
    opacity: 0.9;
    transform: scale(1.06);
  }
}

.stamp-preview-overlay {
  position: fixed;
  inset: 0;
  z-index: 1200;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow-y: auto;
  padding: 1.5rem;
  background: rgba(8, 12, 16, 0.74);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
}

.stamp-preview-dialog {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 17rem;
  max-width: 86vw;
  padding: 2rem 1.5rem 1.45rem;
  border: 1px solid var(--border-light);
  border-radius: 18px;
  background:
    radial-gradient(circle at 50% 38%, rgba(255, 122, 26, 0.12) 0%, transparent 62%), var(--bg-card);
  overflow: hidden;
}

.stamp-preview-close {
  position: absolute;
  top: 0.65rem;
  right: 0.65rem;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.9rem;
  height: 1.9rem;
  border: 0;
  border-radius: 999px;
  background: var(--alpha-neutral-08, rgba(128, 128, 128, 0.1));
  color: var(--text-tertiary);
  font-size: 1.25rem;
  line-height: 1;
  cursor: pointer;
  transition:
    color 0.15s ease,
    background 0.15s ease,
    transform 0.15s ease;
}

.stamp-preview-close:hover {
  background: var(--alpha-neutral-12);
  color: var(--text-primary);
  transform: scale(1.06);
}

.stamp-preview-stage {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 6.5rem;
  height: 6.5rem;
}

.stamp-preview-stage.has-saucer::before {
  position: absolute;
  top: 50%;
  left: 50%;
  width: 90%;
  height: 90%;
  border-radius: 999px;
  background: var(--stamp-saucer-bg);
  content: '';
  transform: translate(-50%, -50%);
  z-index: 0;
}

.stamp-preview-img {
  position: relative;
  width: 100%;
  height: 100%;
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
  user-select: none;
  z-index: 1;
}

.stamp-preview-svg {
  position: relative;
  width: 92%;
  height: 92%;
  color: #ff7a1a;
  filter: drop-shadow(0 6px 14px rgba(255, 122, 26, 0.2));
  z-index: 1;
}

@media (prefers-color-scheme: dark) {
  .dashboard-view,
  .stamp-preview-overlay {
    --stamp-saucer-bg: #121c27;
    --stamp-saucer-shadow: 0 3px 14px rgba(0, 0, 0, 0.5);
  }
}

.stamp-preview-call {
  margin-top: 0.8rem;
  color: var(--text-primary);
  font-size: 1.35rem;
  font-weight: 800;
  letter-spacing: 0.08em;
  line-height: 1.15;
  text-align: center;
}

.stamp-preview-enter-active,
.stamp-preview-leave-active {
  transition: opacity 0.2s ease;
}

.stamp-preview-enter-active .stamp-preview-dialog,
.stamp-preview-leave-active .stamp-preview-dialog {
  transition:
    transform 0.22s cubic-bezier(0.22, 1, 0.36, 1),
    opacity 0.2s ease;
}

.stamp-preview-enter-from,
.stamp-preview-leave-to {
  opacity: 0;
}

.stamp-preview-enter-from .stamp-preview-dialog,
.stamp-preview-leave-to .stamp-preview-dialog {
  opacity: 0;
  transform: scale(0.92) translateY(8px);
}

.history-row.active .history-index-bg {
  color: var(--color-speaking);
  opacity: 0.095;
}

.history-row.active {
  border-left-color: var(--color-speaking);
  background: var(--alpha-success-08);
}

@media (hover: hover) and (pointer: fine) {
  .history-row:hover {
    background: var(--dashboard-card-bg-hover);
  }

  .history-row.active:hover {
    background: var(--alpha-success-08);
  }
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
  padding-right: 2.2rem;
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
  right: -0.25rem;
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
  gap: 0.18rem;
  width: 100%;
  min-height: calc(0.78rem * 1.3 * 4 + 0.45rem);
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
  font-weight: 500;
  line-height: 1.25;
}

.history-tags-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.25rem 0.35rem;
  width: 100%;
  min-width: 0;
}

.history-loc,
.history-qth {
  display: -webkit-box;
  width: 100%;
  max-width: 100%;
  color: var(--text-tertiary);
  font-size: 0.76rem;
  font-weight: 400;
  line-height: 1.35;
  overflow: hidden;
  text-overflow: ellipsis;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
}

.history-meta-icon {
  display: inline-block;
  width: 0.74rem;
  height: 0.74rem;
  margin-right: 0.22rem;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
  opacity: 0.72;
  vertical-align: -0.1em;
}

.history-grid-tag {
  display: inline-block;
  padding: 0 0.28rem;
  border-radius: 3px;
  background: var(--alpha-neutral-12);
  color: var(--text-secondary);
  font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
  font-size: 0.68rem;
  font-weight: 600;
  letter-spacing: 0.02em;
  line-height: 1.4;
  white-space: nowrap;
}

.history-freq-tag {
  color: var(--text-secondary);
  font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
  font-size: 0.72rem;
  line-height: 1.4;
  white-space: nowrap;
}

.history-icon-pair {
  white-space: nowrap;
}

.history-qth-part.has-next {
  margin-right: 0.42rem;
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
  white-space: nowrap;
}

.history-time-summary.on {
  background: transparent;
}

/* 章册筛选栏与卡片时间行 */
.stamps-filter-bar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.45rem;
  padding: 0 0.65rem 0.2rem;
}

.search-box {
  position: relative;
  display: inline-flex;
  align-items: center;
}

.panel-input,
.panel-select {
  min-height: 1.9rem;
  padding: 0.25rem 0.55rem;
  border: 1px solid var(--border-light);
  border-radius: 4px;
  background: var(--dashboard-card-bg-soft);
  color: var(--text-primary);
  font-family: inherit;
  font-size: 0.82rem;
  line-height: 1.25;
  box-sizing: border-box;
}

.panel-select {
  background: var(--bg-card);
}

.panel-input:focus,
.panel-select:focus {
  outline: none;
}

.panel-input:focus-visible {
  border-color: var(--color-primary);
}

.search-input {
  width: 12.5rem;
  padding-right: 1.65rem;
}

.search-clear-btn {
  position: absolute;
  right: 0.25rem;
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

@media (hover: hover) and (pointer: fine) {
  .search-clear-btn:hover {
    color: var(--text-primary);
    background: var(--dashboard-card-bg-hover);
  }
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

.stamps-more-bar {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.45rem;
  padding: 0.25rem 0.65rem 0.55rem;
}

/* ===== 5. 点名台 ===== */
.roll-status-pill {
  padding: 0.1rem 0.5rem;
  border-radius: 999px;
  background: var(--dashboard-card-bg-soft);
  color: var(--text-tertiary);
  font-size: 0.74rem;
  font-weight: 500;
}

.roll-status-pill.running {
  background: var(--alpha-success-12);
  color: var(--color-speaking);
  font-weight: 600;
}

.roll-status-pill.stopped {
  background: var(--alpha-warning-08);
  color: var(--brand-warning);
}

.roll-meta-bar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.6rem 1rem;
  padding: 0 0.65rem 0.25rem;
}

.roll-stat {
  display: inline-flex;
  align-items: baseline;
  gap: 0.28rem;
}

.roll-stat-label,
.roll-stat-unit {
  color: var(--text-tertiary);
  font-size: 0.78rem;
}

.roll-stat-val {
  color: var(--text-primary);
  font-size: 1.05rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.roll-stat-val.accent {
  color: var(--color-speaking);
}

.roll-manual-form {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
}

.roll-manual-input {
  width: 9.2rem;
  text-transform: uppercase;
}

.inline-tip {
  color: var(--text-tertiary);
  font-size: 0.78rem;
}

.roll-body {
  padding: 0.55rem 0.65rem;
}

.table-wrap {
  width: 100%;
  overflow-x: auto;
  border: 1px solid var(--border-light);
  border-radius: 6px;
  background: var(--dashboard-card-bg-soft);
}

.data-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.84rem;
}

.data-table th {
  text-align: left;
  padding: 0.55rem 0.72rem;
  background: var(--dashboard-card-bg-subtle);
  color: var(--text-secondary);
  font-weight: 600;
  font-size: 0.78rem;
  border-bottom: 1px solid var(--border-light);
  white-space: nowrap;
}

.data-table td {
  padding: 0.52rem 0.72rem;
  border-bottom: 1px solid var(--border-light);
  color: var(--text-primary);
  white-space: nowrap;
}

.data-table tbody tr:last-child td {
  border-bottom: none;
}

@media (hover: hover) and (pointer: fine) {
  .data-table tbody tr:hover {
    background: var(--dashboard-card-bg-hover);
  }
}

.data-table tbody tr.hot,
.m-card.hot {
  background: var(--alpha-success-08);
  transition: background 1.5s ease-out;
}

.data-table th.col-num,
.data-table td.col-num {
  width: 1%;
  text-align: center;
}

.roll-table {
  table-layout: fixed;
  min-width: 820px;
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
  width: 15%;
}

.col-w-qth {
  width: 20%;
}

.col-w-grid {
  width: 96px;
}

.col-w-ant {
  width: 13%;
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
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--text-tertiary);
  font-size: 1rem;
  line-height: 1;
  cursor: pointer;
  opacity: 0.65;
  transition:
    opacity 0.15s,
    color 0.15s,
    background 0.15s;
}

@media (hover: hover) and (pointer: fine) {
  .row-del-btn:hover {
    opacity: 1;
    color: var(--brand-danger-strong);
    background: var(--dashboard-card-bg-hover);
  }
}

.callsign-cell {
  font-weight: 700;
}

.mono {
  font-family: 'IntelOneMono', monospace;
  font-variant-numeric: tabular-nums;
}

.dim {
  color: var(--text-tertiary);
}

.editable-cell {
  position: relative;
  cursor: pointer;
  overflow: hidden;
  text-overflow: ellipsis;
}

@media (hover: hover) and (pointer: fine) {
  .editable-cell:hover {
    background: var(--dashboard-card-bg-hover);
    box-shadow: inset 0 0 0 1px var(--border-light);
  }
}

.editable-cell.is-editing {
  background: var(--dashboard-card-bg-hover);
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
  color: var(--text-tertiary);
  opacity: 0.55;
}

.cell-input {
  width: 100%;
  min-width: 0;
  padding: 0.2rem 0.4rem;
  border: 1px solid var(--color-primary);
  border-radius: 4px;
  background: var(--bg-card);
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
  gap: 0.45rem;
}

.m-card {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  padding: 0.65rem 0.75rem;
  border-radius: 6px;
  background: var(--dashboard-card-bg-soft);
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
  font-size: 0.74rem;
  color: var(--text-tertiary);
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
  padding: 0.32rem 0.48rem;
  border: 1px solid var(--border-light);
  border-radius: 4px;
  background: var(--dashboard-card-bg-subtle);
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

/* ===== 布局编辑栏（完全对齐仪表盘） ===== */
.dashboard-layout-section {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.35rem;
  margin-top: 1.65rem;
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

.dashboard-layout-drawer {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
}

.dashboard-layout-toolbar {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.55rem;
  min-height: 2rem;
  width: 100%;
}

.dashboard-layout-text-button,
.hero-elements-editor label,
.hidden-panels button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.dashboard-layout-text-button {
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

.dashboard-layout-toolbar.editing .dashboard-layout-text-button {
  color: var(--text-secondary);
}

.dashboard-layout-text-button.is-primary,
.dashboard-layout-toolbar.editing .dashboard-layout-text-button:first-child {
  color: var(--color-primary);
}

@media (hover: hover) and (pointer: fine) {
  .dashboard-layout-text-button:hover {
    color: var(--text-primary);
  }
}

.hidden-panels,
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

.hidden-panels button {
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

/* ===== 旧版浏览器降级兼容（与仪表盘一致） ===== */
@supports not (display: grid) {
  .station-info-strip,
  .contact-list,
  .history-list {
    display: flex;
    flex-wrap: wrap;
    margin: -0.225rem;
    padding: 0.325rem 0.425rem;
  }

  .station-info-item,
  .contact-row,
  .history-row {
    flex: 1 1 11.5rem;
    margin: 0.225rem;
  }

  .m-roll-grid {
    display: flex;
    flex-wrap: wrap;
    margin: -0.2rem;
  }

  .m-roll-grid > .m-roll-field {
    flex: 1 1 calc(50% - 0.5rem);
    min-width: 0;
    margin: 0.2rem;
  }

  .hero-content {
    display: flex;
    align-items: stretch;
  }

  .hero-station {
    flex: 1 1 auto;
  }

  .hero-metrics {
    display: flex;
    flex-direction: column;
    flex: 0 0 auto;
  }

  .hero-empty,
  .empty-state {
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .empty-state {
    flex: 1 1 100%;
    margin: 0.225rem;
  }
}

@supports not (gap: 1rem) {
  .dashboard-view > * + * {
    margin-top: 0.75rem;
  }

  .dashboard-layout-toolbar > * + *,
  .hidden-panels > * + *,
  .hero-elements-editor > * + *,
  .panel-layout-actions > * + *,
  .speaker-identity > * + *,
  .speaker-contact-meta > * + *,
  .contact-topline > * + *,
  .history-topline > * + * {
    margin-left: 0.4rem;
  }

  .geo-block > * + *,
  .speaker-details > * + *,
  .history-meta > * + * {
    margin-left: 0.45rem;
  }

  .screen-mode-content > * + *,
  .contact-name > * + *,
  .history-name > * + * {
    margin-top: 0.35rem;
  }

  .hero-content > * + *,
  .hero-metrics > * + *,
  .contact-row > * + *,
  .history-row > * + * {
    margin-top: 0.5rem;
  }
}

/* ===== 响应式断点（与仪表盘一致：760px / 520px / 375px） ===== */
@media (max-width: 760px) {
  .dashboard-view {
    height: auto;
    margin-top: 0.5rem;
  }

  .hero-content {
    grid-template-columns: 1fr;
    gap: 0.75rem;
    padding-top: 1.6rem;
  }

  .hero-content.with-stacked-clock {
    padding-top: 2.75rem;
  }

  .hero-content.with-device-select {
    padding-top: 3.1rem;
  }

  .hero-content.with-stacked-clock.with-device-select {
    padding-top: 4.1rem;
  }

  .hero-content.without-clock {
    padding-top: 0;
  }

  .hero-empty.with-clock {
    padding-top: 2rem;
  }

  .hero-empty.with-device-select {
    padding-top: 3.1rem;
  }

  .hero-empty.with-stacked-clock {
    padding-top: 2.75rem;
  }

  .hero-empty.with-stacked-clock.with-device-select {
    padding-top: 4.1rem;
  }

  .hero-metrics {
    grid-template-columns: auto;
    justify-content: end;
    justify-self: stretch;
  }

  .metric-block {
    min-width: 0;
  }

  .metric-block strong {
    font-size: 1.25rem;
  }

  .speaker-callsign,
  .speaker-contact-count {
    font-size: 2.75rem;
    font-size: clamp(2.45rem, 12vw, 3.2rem);
  }

  .speaker-contact-meta {
    flex-basis: 100%;
  }

  .speaker-clock {
    flex-direction: column;
    align-items: flex-end;
    gap: 0.18rem;
  }

  .speaker-clock-divider {
    display: none;
  }

  .history-row {
    min-height: 6rem;
  }

  .desktop-only {
    display: none;
  }

  .mobile-cards {
    display: flex;
  }

  .search-input {
    width: 10rem;
  }

  @supports not (display: grid) {
    .hero-content {
      flex-direction: column;
    }

    .hero-metrics {
      align-self: flex-end;
    }
  }
}

@media (max-width: 520px) {
  .dashboard-hero {
    padding: 0.8rem 0.9rem;
  }

  .station-info-strip,
  .contact-list,
  .history-list {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .station-info-item,
  .contact-row,
  .history-row {
    min-width: 0;
  }

  .station-info-card {
    min-width: 0;
    max-width: none;
    min-height: 4.5rem;
  }

  .speaker-details {
    padding-left: 0;
  }

  .hero-metrics {
    grid-template-columns: 1fr;
    justify-self: end;
  }

  .contact-row,
  .history-row {
    gap: 0.5rem;
    min-height: 5.9rem;
    padding: 0.72rem 0.75rem 0.65rem;
  }

  .empty-state {
    min-height: 6.6rem;
  }

  @supports not (display: grid) {
    .station-info-item,
    .contact-row,
    .history-row {
      flex-basis: calc(50% - 0.45rem);
      min-width: 0;
    }
  }
}

@media (max-width: 375px) {
  .station-info-strip,
  .contact-list,
  .history-list {
    grid-template-columns: minmax(0, 1fr);
  }

  @supports not (display: grid) {
    .station-info-item,
    .contact-row,
    .history-row {
      flex-basis: 100%;
    }
  }
}
</style>
