// Run the original extensionless TypeScript imports without installing tsx.
import { registerHooks } from 'node:module'
registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.includes('/legacy/') && /^\.\.?\//.test(specifier) && !specifier.endsWith('.ts'))
      return next(specifier + '.ts', context)
    return next(specifier, context)
  }
})
