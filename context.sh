#!/bin/sh
#
# What a session this module started runs at its start and at each prompt, to be
# told where it is: its place, the modules on its kehikko and the skills loaded
# for it (see context.ts).
#
#   /bin/sh context.sh <SessionStart|UserPromptSubmit|SubagentStart>
#
# At SubagentStart (a subagent the session spawns) it is told what a subagent is told
# (`subagentNotes`, protocol 2.61.0): the place, what the modules on the kehikko say to
# agents, and the guards there — a subagent starts with only its task. Codex hands a
# subagent's hooks the parent conversation's `session_id`, and adds the answer's
# `additionalContext` to the subagent's context.
#
# It is one of the hooks this module gives a Codex session for that one process
# (`-c hooks.SessionStart`, `-c hooks.UserPromptSubmit`; see `hookArgs` in
# program.ts), copied into the session's own folder (`sessionKit` in skills.ts)
# beside `kehikot/token`, `kehikot/stable`, `kehikot/origin` and `kehikot/registration`, which this
# module wrote there 0600 for this one session. Codex adds what a SessionStart or
# UserPromptSubmit hook prints as `hookSpecificOutput.additionalContext` to what
# the model is given, as a developer message (measured on 0.164.0 with a scratch
# CODEX_HOME and a stand-in for the model); that is the whole point of it, so
# unlike tell.sh this one prints — and only the answer of this module's own
# server, only when it is that answer.
#
#   - Only the session id leaves, except for explicit reply, cancel and supersede
#     commands. Those go to the local module on a pipe for a matching decision.
#   - The token goes to curl on a pipe, never on a command line.
#   - It speaks only to this computer: the origin is checked to be loopback,
#     and no proxy is used.
#   - It never holds the session up for long and never fails it: four seconds
#     at most, every outcome is exit 0, and anything that is not this module's
#     answer is nothing.

event=${1-}
case $event in SessionStart | UserPromptSubmit | SubagentStart | PostToolUse) ;; *) exit 0 ;; esac

here=$(/usr/bin/dirname "$0")/kehikot
token=$(/bin/cat "$here/token" 2>/dev/null)
origin=$(/bin/cat "$here/origin" 2>/dev/null)
case $token in '' | *[!A-Za-z0-9_-]*) exit 0 ;; esac
[ ${#token} -le 64 ] || exit 0
# Kehikot's launch key (protocol 2.148.0), which the module's doors ask of every write: in this session's
# environment when Kehikot started it, checked for its spelling, and sent on curl's config pipe, never argv.
launch=${KEHIKOT_LAUNCH_SECRET-}
case $launch in *[!A-Za-z0-9_-]*) launch= ;; esac
launched=
[ -z "$launch" ] || launched="header = \"authorization: Bearer $launch\""
keyed() { printf 'header = "x-module-ticket: %s"\n%s\n' "$1" "$launched"; }

curl=/usr/bin/curl
sed=/usr/bin/sed
[ -x "$curl" ] && [ -x "$sed" ] || exit 0

# The hook's input is one line of JSON. Inside its strings a quote is escaped, so a
# quoted key followed by a colon is only ever a real key (the prompt cannot fake one).
input=$(/usr/bin/head -c 262144 2>/dev/null | /usr/bin/tr -d '\n\r')
session=$(printf '%s' "$input" | "$sed" -n 's/.*"session_id" *: *"\([0-9a-f-]\{36\}\)".*/\1/p')
case $session in '' | *[!0-9a-f-]*) exit 0 ;; esac
# Between tool calls (Jalez/kehikko#558): a subagent's own tool call (Codex hands it the parent's session_id, and
# its own agent_id) is not the session's turn; what waits is told to the session itself. Only the payload's own key matches.
if [ "$event" = PostToolUse ]; then
  case $input in *'"agent_id":'*) exit 0 ;; esac
fi

# Decode only possible commands, and send just the two fields the door needs.
# A note quoting a reply, a subagent hook or incomplete JSON cannot supply one.
decision=
if [ "$event" = UserPromptSubmit ]; then
  case $input in
    *'"reply '*|*'"cancel '*|*'"supersede '*)
      decision=$(printf '%s' "$input" | /usr/bin/perl -T -MJSON::PP -e '
        my $hook = decode_json(<STDIN>);
        exit if exists $hook->{agent_id} || $hook->{session_id} ne $ARGV[0];
        my $code = qr/(?:[0-9a-f]{8}(?:-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})?|legacy-[0-9]{1,16})/;
        my $text = $hook->{prompt};
        exit if ref($text) || $text !~ /\A(?:reply $code \s*\S.*|cancel $code|supersede $code $code)\s*\z/s;
        print encode_json({ session_id => $ARGV[0], prompt => $text });
      ' "$session" 2>/dev/null)
      ;;
  esac
fi

ask() {
  case $1 in http://127.0.0.1:[0-9]*) ;; *) return 1 ;; esac
  if [ -n "$decision" ]; then
    printf '%s' "$decision" | {
      keyed "$token" |
        "$curl" -q --config - --silent --fail --max-time 4 --connect-timeout 1 --noproxy '*' \
          --header 'content-type: application/json' --data-binary @/dev/fd/3 \
          --request POST "$1/api/context?event=$event&session=$session" 2>/dev/null
    } 3<&0
    return $?
  fi
  keyed "$token" |
    "$curl" -q --config - --silent --fail --max-time 4 --connect-timeout 1 --noproxy '*' \
      --request POST "$1/api/context?event=$event&session=$session" 2>/dev/null
}

# Kehikot's stable address for this module first (`kehikot/stable`, the host's `/m/<this module>`, which
# follows it to whatever port it bound), then the origin it served on, then what its registration says now.
# No answer from one (nothing listening, or something else answering) is a reason to ask the next. An
# answer with nothing in it is an answer.
stable=$(/bin/cat "$here/stable" 2>/dev/null)
said=
asked=1
[ -n "$stable" ] && said=$(ask "$stable") && asked=0
if [ "$asked" -ne 0 ]; then
  said=$(ask "$origin")
  asked=$?
fi
if [ "$asked" -ne 0 ] && [ -f "$here/registration" ]; then
  reg=$(/bin/cat "$here/registration" 2>/dev/null)
  if [ -f "$reg" ]; then
    url=$("$sed" -n 's/.*"url"[[:space:]]*:[[:space:]]*"\(http:\/\/127\.0\.0\.1:[0-9]*\)".*/\1/p' "$reg" | /usr/bin/head -n 1)
    [ -n "$url" ] && [ "$url" != "$origin" ] && said=$(ask "$url")
  fi
fi

case $said in '{"hookSpecificOutput":'*) printf '%s\n' "$said" ;; esac
exit 0
