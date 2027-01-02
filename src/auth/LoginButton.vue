<template>
  <div class="auth-box">
    <template v-if="mode === 'local'">
      <span class="auth-pill local" title="No Supabase credentials — data stays in this browser">
        Local mode
      </span>
    </template>
    <template v-else-if="!user">
      <button class="btn-google" type="button" @click="signInWithGoogle">
        <span class="google-mark" aria-hidden="true">
          <svg viewBox="0 0 48 48" focusable="false">
            <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
            <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.18 5.48-4.69 7.18l7.73 6c4.51-4.18 7-10.36 7-17.65z"/>
            <path fill="#FBBC05" d="M10.53 28.59A14.43 14.43 0 0 1 9.75 24c0-1.6.27-3.15.78-4.59l-7.97-6.19A23.87 23.87 0 0 0 0 24c0 3.87.93 7.53 2.56 10.78l7.97-6.19z"/>
            <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.98-5.8l-7.73-6c-2.15 1.45-4.92 2.3-8.25 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
          </svg>
        </span>
        <span>Sign in with Google</span>
      </button>
    </template>
    <template v-else>
      <span
        class="auth-pill"
        :class="role || 'viewer'"
        :title="roleTitle"
      >
        {{ roleLabel }}
      </span>
      <span class="auth-email">{{ user.email }}</span>
      <button class="btn-ghost" @click="signOut">Sign out</button>
    </template>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useAuth } from './useAuth'

const {
  user,
  role,
  mode,
  signInWithGoogle,
  signOut
} = useAuth()

const roleLabel = computed(() =>
  role.value === 'admin' ? 'Admin' : role.value === 'editor' ? 'Editor' : 'Viewer'
)

const roleTitle = computed(() =>
  role.value === 'admin'
    ? 'You can edit the tree and admin-only fields'
    : role.value === 'editor'
      ? 'You can edit the tree'
      : 'Read-only — ask an editor for access'
)
</script>

<style scoped>
.auth-box {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: none;
}
.auth-email {
  font-size: 12px;
  color: var(--muted);
  max-width: 180px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.auth-pill {
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.6px;
  text-transform: uppercase;
  padding: 4px 10px;
  border-radius: 20px;
  border: 1px solid var(--line);
}
.auth-pill.editor {
  color: var(--amber);
  border-color: rgba(245, 165, 36, 0.5);
  background: rgba(245, 165, 36, 0.1);
}
.auth-pill.admin {
  color: #86efac;
  border-color: rgba(134, 239, 172, 0.5);
  background: rgba(134, 239, 172, 0.1);
}
.auth-pill.viewer {
  color: var(--ink2);
  background: var(--card);
}
.auth-pill.local {
  color: var(--ink2);
  border-style: dashed;
}
.btn-google {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  background: linear-gradient(180deg, rgba(31, 35, 48, 0.96), rgba(18, 21, 30, 0.96));
  border: 1px solid rgba(245, 165, 36, 0.55);
  color: var(--ink);
  padding: 7px 15px 7px 9px;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 600;
  font-family: inherit;
  cursor: pointer;
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.18), 0 7px 22px rgba(0, 0, 0, 0.18);
  transition: border-color 0.15s ease, background 0.15s ease, box-shadow 0.15s ease;
}
.google-mark {
  display: grid;
  place-items: center;
  width: 20px;
  height: 20px;
  flex: none;
}
.google-mark svg {
  display: block;
  width: 18px;
  height: 18px;
  filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.35));
}
.btn-google:hover {
  background: linear-gradient(180deg, rgba(41, 39, 38, 0.98), rgba(24, 24, 29, 0.98));
  border-color: var(--amber);
  box-shadow: 0 0 0 1px rgba(245, 165, 36, 0.08), 0 8px 24px rgba(0, 0, 0, 0.28);
}
.btn-google:focus-visible {
  outline: 3px solid rgba(90, 169, 255, 0.55);
  outline-offset: 2px;
}
.btn-ghost {
  background: transparent;
  border: 1px solid var(--line);
  color: var(--ink2);
  padding: 8px 15px;
  border-radius: 8px;
  font-size: 13px;
  font-family: inherit;
  cursor: pointer;
}
.btn-ghost:hover {
  background: var(--card);
  color: var(--ink);
}
</style>
