export function isGitCommitCommand(command: string): boolean {
  return /\bgit\s+(?:(?:-[Cc]\s+\S+|--[\w-]+(?:=\S+)?)\s+)*commit\b/.test(command)
}
