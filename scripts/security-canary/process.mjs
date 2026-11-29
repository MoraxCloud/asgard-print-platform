import { spawn } from 'node:child_process'

function quoteCmd(value) {
  return `"${value.replaceAll('"', '\\"')}"`
}

export function npmInvocation(args, env = process.env) {
  if (env.npm_execpath && /\.js$/i.test(env.npm_execpath)) {
    return { command: process.execPath, args: [env.npm_execpath, ...args] }
  }
  if (process.platform === 'win32') {
    const command = ['npm.cmd', ...args].map(quoteCmd).join(' ')
    return { command: env.ComSpec || 'cmd.exe', args: ['/d', '/s', '/c', command] }
  }
  return { command: 'npm', args }
}

export function spawnInProcessGroup(command, args, options = {}) {
  return spawn(command, args, {
    ...options,
    detached: process.platform !== 'win32',
    windowsHide: true,
  })
}

export function signalProcessTree(child, signal) {
  if (!child.pid || child.exitCode !== null || child.signalCode !== null) return
  if (process.platform === 'win32') {
    const args = ['/pid', String(child.pid), '/T']
    if (signal === 'SIGKILL') args.push('/F')
    spawn('taskkill', args, { stdio: 'ignore', windowsHide: true })
    return
  }
  try {
    process.kill(-child.pid, signal)
  } catch (error) {
    if (error?.code !== 'ESRCH') throw error
  }
}

export async function terminateProcessTree(child, { graceMs = 5_000 } = {}) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return
  await new Promise(resolve => {
    let killTimer
    let finishTimer
    const finish = () => {
      clearTimeout(killTimer)
      clearTimeout(finishTimer)
      child.off('exit', finish)
      resolve()
    }
    child.once('exit', finish)
    signalProcessTree(child, 'SIGTERM')
    killTimer = setTimeout(() => {
      signalProcessTree(child, 'SIGKILL')
      finishTimer = setTimeout(finish, 1_000)
    }, graceMs)
  })
}
