import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nProvider } from '@/i18n';
import { DeleteDialog, isConfirmationValid } from '@/components/resource/DeleteDialog';
import { ConfigMapDataEditor } from '@/pages/configmaps/ConfigMapDataEditor';
import { ConfigMapCreateDialog } from '@/pages/configmaps/ConfigMapCreateDialog';

/**
 * Dialog behaviour.
 *
 * The rules under test are the ones the old console got wrong: batch deletion
 * accepting a substring, data keys being unchecked, and a create form letting an
 * invalid DNS name through to the API.
 */

function renderZh(ui: React.ReactElement) {
  return render(<I18nProvider locale="zh">{ui}</I18nProvider>);
}

describe('DeleteDialog confirmation', () => {
  it('requires the exact name before enabling delete', async () => {
    renderZh(
      <DeleteDialog open onOpenChange={() => undefined} names={['app-config']} resource="configmaps"
        noun="配置字典" onConfirm={() => undefined} />,
    );

    const confirm = screen.getByRole('button', { name: '删除' });
    expect(confirm.hasAttribute('disabled')).toBe(true);

    const input = screen.getByRole('textbox');
    await userEvent.type(input, 'app-conf');
    // One object is confirmed by its name verbatim; a prefix is not enough.
    expect(confirm.hasAttribute('disabled')).toBe(true);

    await userEvent.type(input, 'ig');
    await waitFor(() => expect(confirm.hasAttribute('disabled')).toBe(false));
  });

  it('accepts part of one name for a batch, never a bare count', async () => {
    /*
     * A batch must be confirmed by a **name**, not by how many rows were ticked: "3"
     * confirms that the reader selected three things, not *these* three, so a selection
     * that picked up a neighbouring row would still delete it. Typing part of one of the
     * selected names proves the reader is looking at the names and is short enough to
     * actually do (the old console wanted every name verbatim, which nobody types).
     */
    renderZh(
      <DeleteDialog open onOpenChange={() => undefined} names={['argo', 'cert-manager']} resource="projects"
        noun="项目" onConfirm={() => undefined} />,
    );

    const confirm = screen.getByRole('button', { name: '删除' });
    const input = screen.getByRole('textbox');

    await userEvent.type(input, '2');
    expect(confirm.hasAttribute('disabled')).toBe(true);

    await userEvent.clear(input);
    await userEvent.type(input, 'arg');
    await waitFor(() => expect(confirm.hasAttribute('disabled')).toBe(false));
  });

  it('does not accept text that matches none of the selected names', async () => {
    renderZh(
      <DeleteDialog open onOpenChange={() => undefined} names={['argo', 'cert-manager']} resource="projects"
        noun="项目" onConfirm={() => undefined} />,
    );

    await userEvent.type(screen.getByRole('textbox'), 'zzz');
    expect(screen.getByRole('button', { name: '删除' }).hasAttribute('disabled')).toBe(true);
  });
});

describe('isConfirmationValid', () => {
  it('keeps a single object strict and lets a batch match a part of any name', () => {
    expect(isConfirmationValid(['web-config'], 'web-config')).toBe(true);
    expect(isConfirmationValid(['web-config'], 'web')).toBe(false);
    expect(isConfirmationValid(['a', 'b'], 'a')).toBe(true);
    expect(isConfirmationValid(['a', 'b'], '2')).toBe(false);
    // Whitespace and case are transcription noise, not intent.
    expect(isConfirmationValid(['Argo'], 'argo')).toBe(true);
    expect(isConfirmationValid(['argo'], '  argo  ')).toBe(true);
    expect(isConfirmationValid(['argo'], '')).toBe(false);
  });
});

describe('ConfigMapDataEditor', () => {
  it('refuses an empty key and a duplicate key', async () => {
    const onChange = vi.fn();
    renderZh(<ConfigMapDataEditor value={{ existing: '1' }} onChange={onChange} />);

    await userEvent.click(screen.getByRole('button', { name: /添加数据/ }));
    await userEvent.click(screen.getByRole('button', { name: '保存' }));
    expect(await screen.findByText('请设置键名。')).toBeTruthy();

    const keyInput = screen.getByRole('textbox', { name: '键' });
    await userEvent.type(keyInput, 'existing');
    await userEvent.click(screen.getByRole('button', { name: '保存' }));
    expect(await screen.findByText(/重复/)).toBeTruthy();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('adds a pair once the key is valid', async () => {
    const onChange = vi.fn();
    renderZh(<ConfigMapDataEditor value={{}} onChange={onChange} />);

    await userEvent.click(screen.getByRole('button', { name: /添加数据/ }));
    await userEvent.type(screen.getByRole('textbox', { name: '键' }), 'app-config');
    await userEvent.type(screen.getByRole('textbox', { name: '值' }), 'a: 1');
    await userEvent.click(screen.getByRole('button', { name: '保存' }));

    expect(onChange).toHaveBeenCalledWith({ 'app-config': 'a: 1' });
  });

  it('rejects a key containing a slash but accepts a filename-style key', async () => {
    const onChange = vi.fn();
    renderZh(<ConfigMapDataEditor value={{}} onChange={onChange} />);

    await userEvent.click(screen.getByRole('button', { name: /添加数据/ }));
    await userEvent.type(screen.getByRole('textbox', { name: '键' }), 'a/b');
    await userEvent.click(screen.getByRole('button', { name: '保存' }));
    expect(await screen.findByText(/不能包含斜杠/)).toBeTruthy();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('accepts a key that looks like a filename', async () => {
    const onChange = vi.fn();
    renderZh(<ConfigMapDataEditor value={{}} onChange={onChange} />);

    await userEvent.click(screen.getByRole('button', { name: /添加数据/ }));
    await userEvent.type(screen.getByRole('textbox', { name: '键' }), 'app.yaml');
    await userEvent.type(screen.getByRole('textbox', { name: '值' }), 'k: v');
    await userEvent.click(screen.getByRole('button', { name: '保存' }));

    expect(onChange).toHaveBeenCalledWith({ 'app.yaml': 'k: v' });
  });
});

describe('ConfigMapCreateDialog', () => {
  it('blocks the next step on an invalid name', async () => {
    renderZh(
      <ConfigMapCreateDialog open onOpenChange={() => undefined} namespace="default" onSubmit={() => undefined} />,
    );

    await userEvent.type(screen.getByRole('textbox', { name: /名称/ }), 'Bad_Name');
    await userEvent.click(screen.getByRole('button', { name: '下一步' }));

    expect(await screen.findByText(/名称无效/)).toBeTruthy();
  });

  it('reports a name that is already taken', async () => {
    renderZh(
      <ConfigMapCreateDialog
        open
        onOpenChange={() => undefined}
        namespace="default"
        isNameTaken={async () => true}
        onSubmit={() => undefined}
      />,
    );

    await userEvent.type(screen.getByRole('textbox', { name: /名称/ }), 'app-config');
    await userEvent.click(screen.getByRole('button', { name: '下一步' }));

    expect(await screen.findByText('名称已存在，请输入其他名称。')).toBeTruthy();
  });

  it('advances to the data step and submits the draft', async () => {
    const onSubmit = vi.fn();
    renderZh(<ConfigMapCreateDialog open onOpenChange={() => undefined} namespace="default" onSubmit={onSubmit} />);

    await userEvent.type(screen.getByRole('textbox', { name: /名称/ }), 'new-config');
    await userEvent.click(screen.getByRole('button', { name: '下一步' }));

    await userEvent.click(screen.getByRole('button', { name: /添加数据/ }));
    await userEvent.type(screen.getByRole('textbox', { name: '键' }), 'k');
    await userEvent.type(screen.getByRole('textbox', { name: '值' }), 'v');
    await userEvent.click(screen.getByRole('button', { name: '保存' }));
    await userEvent.click(screen.getByRole('button', { name: '创建' }));

    expect(onSubmit).toHaveBeenCalledWith({ name: 'new-config', namespace: 'default', alias: '', description: '', data: { k: 'v' } });
  });

  it('creates in the project picked in the dialog, not the one it opened with', async () => {
    const onSubmit = vi.fn();
    renderZh(
      <ConfigMapCreateDialog
        open
        onOpenChange={() => undefined}
        namespace="default"
        projects={[
          { value: 'default', label: 'default' },
          { value: 'kube-frontend-demo', label: 'kube-frontend-demo' },
        ]}
        onSubmit={onSubmit}
      />,
    );

    await userEvent.type(screen.getByRole('textbox', { name: /名称/ }), 'new-config');

    // Open the picker and choose the other project.
    await userEvent.click(screen.getByRole('combobox', { name: '项目' }));
    await userEvent.click(await screen.findByRole('option', { name: 'kube-frontend-demo' }));

    await userEvent.click(screen.getByRole('button', { name: '下一步' }));
    await userEvent.click(screen.getByRole('button', { name: '创建' }));

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'new-config', namespace: 'kube-frontend-demo' }),
    );
  });

  it('checks the taken name against the selected project', async () => {
    const isNameTaken = vi.fn(async () => false);
    renderZh(
      <ConfigMapCreateDialog
        open
        onOpenChange={() => undefined}
        namespace="default"
        projects={[
          { value: 'default', label: 'default' },
          { value: 'other', label: 'other' },
        ]}
        isNameTaken={isNameTaken}
        onSubmit={() => undefined}
      />,
    );

    await userEvent.type(screen.getByRole('textbox', { name: /名称/ }), 'app-config');
    await userEvent.click(screen.getByRole('combobox', { name: '项目' }));
    await userEvent.click(await screen.findByRole('option', { name: 'other' }));
    await userEvent.click(screen.getByRole('button', { name: '下一步' }));

    // Names are unique per namespace, so the check must follow the chosen project.
    expect(isNameTaken).toHaveBeenCalledWith('app-config', 'other');
  });

  it('refuses to continue without a project', async () => {
    // "All projects" on the list has no namespace to seed, which is exactly when
    // the reader has to choose one.
    renderZh(<ConfigMapCreateDialog open onOpenChange={() => undefined} namespace="" onSubmit={() => undefined} />);

    await userEvent.type(screen.getByRole('textbox', { name: /名称/ }), 'new-config');
    await userEvent.click(screen.getByRole('button', { name: '下一步' }));

    expect(await screen.findByText('请选择项目')).toBeTruthy();
    // Still on the basic step: the data editor is not rendered.
    expect(screen.queryByRole('button', { name: /添加数据/ })).toBeNull();
  });
});
