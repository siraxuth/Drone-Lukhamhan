import type * as M from 'monaco-editor';
export type ProjectFiles = Record<string, string>;
export type LanguageProblem = {
  uri: string;
  range: {
    start: { line: number; character: number };
    end: { line: number; character: number };
  };
  severity?: number;
  message: string;
  source?: string;
};
type Message = {
  jsonrpc?: string;
  id?: number | string;
  method?: string;
  params?: any;
  result?: any;
  error?: { message: string; code?: number };
};
export class LanguageClient {
  private indexing = false;
  private indexGrace = 0;
  private socket?: WebSocket;
  private sequence = 0;
  private pending = new Map<
    number,
    {
      resolve: (value: any) => void;
      reject: (error: Error) => void;
      timer: ReturnType<typeof setTimeout>;
    }
  >();
  private version = new Map<string, number>();
  private texts = new Map<string, string>();
  private unparsed = new Set<string>();
  private stopped = false;
  private initialized = false;
  private runtimeFiles: ProjectFiles = {};
  private files: ProjectFiles = {};
  onProblems?: (diagnostics: LanguageProblem[]) => void;
  onStatus?: (value: string) => void;
  onReady?: (ready: boolean) => void;
  onDisconnect?: () => void;
  problems = new Map<string, LanguageProblem[]>();
  async connect(files: ProjectFiles, config?: Record<string, number>) {
    this.stopped = false;
    this.indexGrace = Date.now() + 1200;
    this.onStatus?.('กำลังเชื่อม clangd…');
    const response = await fetch('/api/studio/language/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ config }),
    });
    const session = await response.json();
    if (!response.ok) throw new Error(session.error);
    if (this.stopped) return;
    this.runtimeFiles = session.runtimeFiles ?? {};
    this.files = files;
    const socket = (this.socket = new WebSocket(session.url));
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        socket.close();
        reject(new Error('clangd หมดเวลาเชื่อมต่อ'));
      }, 15000);
      socket.onerror = () => {
        clearTimeout(timer);
        reject(new Error('เชื่อมบริการ clangd ไม่สำเร็จ'));
      };
      socket.onopen = () =>
        socket.send(
          JSON.stringify({
            kind: 'open',
            files: { ...this.runtimeFiles, ...files },
          }),
        );
      socket.onmessage = (event) => {
        const msg = JSON.parse(event.data);
        if (msg.kind === 'ready') {
          clearTimeout(timer);
          resolve();
        } else if (msg.kind === 'error') {
          clearTimeout(timer);
          reject(new Error(msg.message));
        }
      };
    });
    socket.onmessage = (event) => {
      const msg = JSON.parse(event.data) as Message & {
        kind?: string;
        message?: string;
      };
      if (msg.method === '$/progress') {
        const progress = msg.params?.value;
        if (progress?.kind === 'begin') this.indexing = true;
        if (progress?.kind === 'end') this.indexing = false;
      }
      if (msg.kind === 'error') {
        this.onStatus?.(msg.message || 'clangd หยุดทำงาน');
        return;
      }
      if (msg.id !== undefined && msg.method) {
        this.send({ jsonrpc: '2.0', id: msg.id, result: null });
        return;
      }
      if (typeof msg.id === 'number') {
        const request = this.pending.get(msg.id);
        if (request) {
          clearTimeout(request.timer);
          this.pending.delete(msg.id);
          // Typing while clangd is answering cancels the old request; that is normal, not an error.
          const stale = msg.error?.code === -32801 || msg.error?.code === -32800;
          msg.error && !stale
            ? request.reject(new Error(msg.error.message))
            : request.resolve(msg.result ?? null);
        }
      }
      if (msg.method === 'textDocument/publishDiagnostics') {
        this.problems.set(
          msg.params.uri,
          msg.params.diagnostics.map((d: LanguageProblem) => ({
            ...d,
            uri: msg.params.uri,
          })),
        );
        this.onProblems?.([...this.problems.values()].flat());
      }
    };
    socket.onclose = () => {
      this.onReady?.(false);
      for (const p of this.pending.values()) {
        clearTimeout(p.timer);
        p.reject(new Error('clangd ตัดการเชื่อมต่อ'));
      }
      this.pending.clear();
      if (!this.stopped) {
        this.initialized = false;
        this.onStatus?.('clangd ตัดการเชื่อมต่อ · กำลังลองใหม่ โค้ดบันทึกตามปกติ');
        this.onDisconnect?.();
      }
    };
    await this.request('initialize', {
      processId: null,
      rootUri: 'file:///workspace',
      workspaceFolders: [{ uri: 'file:///workspace', name: 'Drone Studio' }],
      capabilities: {
        window: { workDoneProgress: true },
        textDocument: {
          synchronization: { didSave: true },
          completion: { completionItem: { snippetSupport: true } },
          hover: { contentFormat: ['markdown', 'plaintext'] },
          signatureHelp: {
            signatureInformation: {
              documentationFormat: ['markdown', 'plaintext'],
            },
          },
          definition: { linkSupport: true },
          rename: { prepareSupport: true },
          publishDiagnostics: { relatedInformation: true },
        },
        workspace: {
          workspaceEdit: { documentChanges: true },
          applyEdit: false,
        },
      },
    });
    this.notify('initialized', {});
    this.initialized = true;
    this.onReady?.(true);
  }
  async waitForIndex() {
    const deadline = Date.now() + 15000;
    while (this.indexing || Date.now() < this.indexGrace) {
      if (Date.now() > deadline)
        throw new Error('clangd ยังทำดัชนีไม่เสร็จ · ลองใหม่ก่อนแก้ชื่อทั้งโปรเจกต์');
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  send(message: Message) {
    if (this.socket?.readyState === 1)
      this.socket.send(JSON.stringify(message));
  }
  request(method: string, params: any): Promise<any> {
    if (this.socket?.readyState !== 1)
      return Promise.reject(new Error('clangd ยังไม่พร้อม'));
    const id = ++this.sequence;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error('clangd ตอบกลับช้าเกินกำหนด'));
      }, 15000);
      this.pending.set(id, { resolve, reject, timer });
      this.send({ jsonrpc: '2.0', id, method, params });
    });
  }
  notify(method: string, params: any) {
    this.send({ jsonrpc: '2.0', method, params });
  }
  sync(model: M.editor.ITextModel) {
    if (!this.initialized || this.socket?.readyState !== 1) return;
    const uri = model.uri.toString();
    const text = model.getValue();
    if (this.texts.get(uri) === text && this.version.has(uri)) return;
    this.texts.set(uri, text);
    const version = (this.version.get(uri) ?? 0) + 1;
    this.version.set(uri, version);
    if (version === 1) {
      this.unparsed.add(uri);
      this.notify('textDocument/didOpen', {
        textDocument: {
          uri,
          version,
          languageId: 'cpp',
          text,
        },
      });
    } else
      this.notify('textDocument/didChange', {
        textDocument: { uri, version },
        contentChanges: [{ text }],
      });
  }
  activate(model: M.editor.ITextModel) {
    // Keep one live AST; closed files remain available through the project index.
    for (const uri of this.version.keys()) {
      if (uri === model.uri.toString()) continue;
      this.notify('textDocument/didClose', { textDocument: { uri } });
      this.version.delete(uri);
      this.texts.delete(uri);
      this.unparsed.delete(uri);
    }
    this.sync(model);
  }
  async completion(model: M.editor.ITextModel, position: Pick<M.Position, 'lineNumber' | 'column'>) {
    const params = this.documentParams(model, position);
    const uri = model.uri.toString();
    if (this.unparsed.has(uri)) {
      const version = this.version.get(uri);
      // On reopening a tab, clangd can initially return unrelated index guesses.
      // A hover request waits for that file's AST without retaining every tab's AST.
      await this.request('textDocument/hover', params);
      if (this.version.get(uri) === version) this.unparsed.delete(uri);
    }
    return this.request('textDocument/completion', params);
  }
  documentParams(
    model: M.editor.ITextModel,
    p: Pick<M.Position, 'lineNumber' | 'column'>,
  ) {
    this.sync(model);
    return {
      textDocument: { uri: model.uri.toString() },
      position: { line: p.lineNumber - 1, character: p.column - 1 },
    };
  }
  updateFiles(files: ProjectFiles) {
    if (this.initialized && this.socket?.readyState === 1) {
      for (const name of Object.keys(this.files))
        if (!(name in files)) {
          const uri = `file:///workspace/${name}`;
          this.notify('textDocument/didClose', { textDocument: { uri } });
          this.version.delete(uri);
          this.texts.delete(uri);
          this.unparsed.delete(uri);
          this.problems.delete(uri);
        }
      const changes = [
        ...Object.entries(files)
          .filter(([name, text]) => this.files[name] !== text)
          .map(([name]) => ({
            uri: `file:///workspace/${name}`,
            type: name in this.files ? 2 : 1,
          })),
        ...Object.keys(this.files)
          .filter((name) => !(name in files))
          .map((name) => ({ uri: `file:///workspace/${name}`, type: 3 })),
      ];
      if (!changes.length) return;
      this.indexGrace = Date.now() + 400;
      this.files = files;
      this.onProblems?.([...this.problems.values()].flat());
      this.socket.send(
        JSON.stringify({
          kind: 'files',
          files: { ...this.runtimeFiles, ...files },
        }),
      );
      if (changes.length)
        this.notify('workspace/didChangeWatchedFiles', { changes });
    }
  }
  close() {
    this.stopped = true;
    this.initialized = false;
    this.onReady?.(false);
    this.socket?.close();
    this.version.clear();
    this.texts.clear();
    this.unparsed.clear();
  }
}
export function registerLanguageFeatures(
  monaco: typeof M,
  client: LanguageClient,
  options: {
    open: (uri: string, range?: M.IRange) => Promise<void>;
    revision?: () => string;
    rename: (
      edits: Array<{ uri: string; range: M.IRange; text: string }>,
      revision?: string,
    ) => Promise<boolean>;
  },
) {
  const range = (r: any) =>
    new monaco.Range(
      r.start.line + 1,
      r.start.character + 1,
      r.end.line + 1,
      r.end.character + 1,
    );
  const position = (p: M.Position) => ({
    line: p.lineNumber - 1,
    character: p.column - 1,
  });
  const params = (model: M.editor.ITextModel, p: M.Position) =>
    client.documentParams(model, p);
  const markdown = (value: any): M.IMarkdownString => ({
    value: typeof value === 'string' ? value : (value?.value ?? ''),
  });
  const completionKind = (kind: number) =>
    ({
      1: monaco.languages.CompletionItemKind.Text,
      2: monaco.languages.CompletionItemKind.Method,
      3: monaco.languages.CompletionItemKind.Function,
      4: monaco.languages.CompletionItemKind.Constructor,
      5: monaco.languages.CompletionItemKind.Field,
      6: monaco.languages.CompletionItemKind.Variable,
      7: monaco.languages.CompletionItemKind.Class,
      8: monaco.languages.CompletionItemKind.Interface,
      9: monaco.languages.CompletionItemKind.Module,
      10: monaco.languages.CompletionItemKind.Property,
      12: monaco.languages.CompletionItemKind.Value,
      13: monaco.languages.CompletionItemKind.Enum,
      14: monaco.languages.CompletionItemKind.Keyword,
      15: monaco.languages.CompletionItemKind.Snippet,
      17: monaco.languages.CompletionItemKind.File,
      21: monaco.languages.CompletionItemKind.Constant,
      22: monaco.languages.CompletionItemKind.Struct,
      25: monaco.languages.CompletionItemKind.TypeParameter,
    })[kind] ?? monaco.languages.CompletionItemKind.Text;
  const scope = (model: M.editor.ITextModel) =>
    model.uri.toString().startsWith('file:///workspace/');
  const disposables: M.IDisposable[] = [];
  disposables.push(
    monaco.languages.registerCompletionItemProvider('cpp', {
      triggerCharacters: ['.', '>', ':'],
      async provideCompletionItems(model, p, _context, token) {
        if (!scope(model)) return { suggestions: [] };
        const version = model.getVersionId();
        const result = await client.completion(model, p);
        if (token.isCancellationRequested || model.isDisposed() || version !== model.getVersionId()) return { suggestions: [], incomplete: true };
        const items = Array.isArray(result) ? result : (result?.items ?? []);
        const word = model.getWordUntilPosition(p);
        return {
          incomplete: !!result?.isIncomplete,
          suggestions: items.map((c: any) => ({
            label: c.label,
            kind: completionKind(c.kind ?? 3),
            detail: c.detail,
            documentation: markdown(c.documentation),
            insertText: c.textEdit?.newText ?? c.insertText ?? c.label,
            insertTextRules:
              c.insertTextFormat === 2
                ? monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet
                : 0,
            range: c.textEdit
              ? range(c.textEdit.range ?? c.textEdit.replace)
              : new monaco.Range(
                  p.lineNumber,
                  word.startColumn,
                  p.lineNumber,
                  p.column,
                ),
            additionalTextEdits: c.additionalTextEdits?.map((e: any) => ({
              range: range(e.range),
              text: e.newText,
            })),
            sortText: c.sortText,
            filterText: c.filterText,
          })),
        };
      },
    }),
  );
  disposables.push(
    monaco.languages.registerHoverProvider('cpp', {
      async provideHover(model, p) {
        if (!scope(model)) return null;
        const h = await client.request('textDocument/hover', params(model, p));
        return h
          ? {
              range: h.range ? range(h.range) : undefined,
              contents: (Array.isArray(h.contents)
                ? h.contents
                : [h.contents]
              ).map(markdown),
            }
          : null;
      },
    }),
  );
  disposables.push(
    monaco.languages.registerSignatureHelpProvider('cpp', {
      signatureHelpTriggerCharacters: ['(', ','],
      async provideSignatureHelp(model, p) {
        if (!scope(model)) return null;
        const h = await client.request(
          'textDocument/signatureHelp',
          params(model, p),
        );
        return h
          ? {
              value: {
                ...h,
                signatures: h.signatures.map((s: any) => ({
                  ...s,
                  documentation: markdown(s.documentation),
                  parameters: s.parameters?.map((p: any) => ({
                    ...p,
                    documentation: markdown(p.documentation),
                  })),
                })),
              },
              dispose() {},
            }
          : null;
      },
    }),
  );
  for (const [provider, method] of [
    ['registerDefinitionProvider', 'textDocument/definition'],
    ['registerDeclarationProvider', 'textDocument/declaration'],
  ] as const)
    disposables.push(
      monaco.languages[provider]('cpp', {
        [provider === 'registerDefinitionProvider'
          ? 'provideDefinition'
          : 'provideDeclaration']: async (
          model: M.editor.ITextModel,
          p: M.Position,
        ) => {
          if (!scope(model)) return null;
          const result = await client.request(method, params(model, p));
          return (Array.isArray(result) ? result : result ? [result] : []).map(
            (l: any) => ({
              uri: monaco.Uri.parse(l.uri ?? l.targetUri),
              range: range(l.range ?? l.targetSelectionRange ?? l.targetRange),
            }),
          );
        },
      } as any),
    );
  disposables.push(
    monaco.languages.registerReferenceProvider('cpp', {
      async provideReferences(model, p, context) {
        if (!scope(model)) return [];
        return (
          (await client.request('textDocument/references', {
            ...params(model, p),
            context,
          })) ?? []
        ).map((l: any) => ({
          uri: monaco.Uri.parse(l.uri),
          range: range(l.range),
        }));
      },
    }),
  );
  const workspaceEdits = (edit: any) => [
    ...Object.entries(edit?.changes ?? {}).flatMap(([uri, changes]) =>
      (changes as any[]).map((e) => ({
        uri,
        range: range(e.range),
        text: e.newText,
      })),
    ),
    ...(edit?.documentChanges ?? []).flatMap(
      (d: any) =>
        d.edits?.map((e: any) => ({
          uri: d.textDocument.uri,
          range: range(e.range),
          text: e.newText,
        })) ?? [],
    ),
  ];
  disposables.push(
    monaco.languages.registerRenameProvider('cpp', {
      async provideRenameEdits(model, p, newName) {
        const revision = options.revision?.();
        await client.waitForIndex();
        const edit = await client.request('textDocument/rename', {
          ...params(model, p),
          newName,
        });
        const edits = workspaceEdits(edit).filter(
          (e) => !e.uri.endsWith('/StudioAutoDeclarations.hpp'),
        );
        if (!(await options.rename(edits, revision))) return { edits: [] };
        return { edits: [] };
      },
    }),
  );
  disposables.push(
    monaco.languages.registerDocumentFormattingEditProvider('cpp', {
      async provideDocumentFormattingEdits(model, options) {
        client.sync(model);
        return (
          (await client.request('textDocument/formatting', {
            textDocument: { uri: model.uri.toString() },
            options,
          })) ?? []
        ).map((e: any) => ({ range: range(e.range), text: e.newText }));
      },
    }),
  );
  disposables.push(
    monaco.languages.registerDocumentSymbolProvider('cpp', {
      async provideDocumentSymbols(model) {
        client.sync(model);
        const convert = (s: any): M.languages.DocumentSymbol => ({
          name: s.name,
          detail: s.detail ?? '',
          kind: Math.max(0, s.kind - 1),
          tags: [],
          range: range(s.range ?? s.location.range),
          selectionRange: range(
            s.selectionRange ?? s.range ?? s.location.range,
          ),
          children: s.children?.map(convert),
        });
        return (
          (await client.request('textDocument/documentSymbol', {
            textDocument: { uri: model.uri.toString() },
          })) ?? []
        ).map(convert);
      },
    }),
  );
  disposables.push(
    monaco.editor.registerCommand(
      'studio.applyLspFix',
      (_accessor, edits, revision) => options.rename(edits, revision),
    ),
  );
  disposables.push(
    monaco.languages.registerCodeActionProvider('cpp', {
      async provideCodeActions(model, r, context) {
        if (!scope(model)) return { actions: [], dispose() {} };
        client.sync(model);
        const revision = options.revision?.();
        const result = await client.request('textDocument/codeAction', {
          textDocument: { uri: model.uri.toString() },
          range: {
            start: {
              line: r.startLineNumber - 1,
              character: r.startColumn - 1,
            },
            end: { line: r.endLineNumber - 1, character: r.endColumn - 1 },
          },
          context: {
            diagnostics: client.problems.get(model.uri.toString()) ?? [],
            only: context.only ? [context.only] : undefined,
          },
        });
        return {
          actions: (result ?? [])
            .filter((a: any) => a.edit)
            .map((a: any) => ({
              title: a.title,
              kind: a.kind ?? 'quickfix',
              command: {
                id: 'studio.applyLspFix',
                title: a.title,
                arguments: [workspaceEdits(a.edit), revision],
              },
            })),
          dispose() {},
        };
      },
    }),
  );
  disposables.push(
    monaco.editor.registerEditorOpener({
      async openCodeEditor(_source, resource, selection) {
        let r: M.IRange | undefined;
        if (selection && 'endLineNumber' in selection)
          r = selection as M.IRange;
        else if (selection)
          r = new monaco.Range(
            selection.lineNumber,
            selection.column,
            selection.lineNumber,
            selection.column,
          );
        await options.open(resource.toString(), r);
        return true;
      },
    }),
  );
  return () => disposables.forEach((d) => d.dispose());
}
