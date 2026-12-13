// Entry point so `node --test apps/backend/test` works with a directory
// argument. Node 22 resolves that positional path as a module, so this file
// pulls in each suite explicitly.
import './bind-host.test.js'
import './server-bind.test.js'
