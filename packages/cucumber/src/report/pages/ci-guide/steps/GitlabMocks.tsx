import type { ComponentChildren } from 'preact';
import { usePageContext } from '../../../shell/start/page-context';
import type { CatalogText } from '../../../../support/view-text';

/** A settings screen of GitLab, drawn, not captured: a capture ages with each GitLab release, unseen. Its own words stay GitLab's. */
function GitlabScreen(props: { readonly aria: CatalogText; readonly title: string; readonly say: string; readonly children: ComponentChildren }) {
  const { translate } = usePageContext();
  return (
    <figure class="gl-mock" role="img" aria-label={translate(props.aria)}>
      <div class="gl-head">
        <b>{props.title}</b>
        <small>{props.say}</small>
      </div>
      <div class="gl-body">{props.children}</div>
    </figure>
  );
}

function GitlabCheckbox({ title, say }: { readonly title: string; readonly say: string }) {
  const { translateKey } = usePageContext();
  return (
    <div class="gl-check on">
      <span class="gl-box" aria-hidden="true">
        ✓
      </span>
      <span>
        <b>{title}</b>
        <small>{say}</small>
      </span>
      <em class="gl-tag">{translateKey('hub.guide.mock.this')}</em>
    </div>
  );
}

/** The push settings of the results repository: both boxes, a project's job token pushing from another project. */
export function PushSettings({ aria }: { readonly aria: CatalogText }) {
  return (
    <GitlabScreen aria={aria} title="Additional permissions" say="Grant additional access permissions to this project's CI/CD job tokens.">
      <GitlabCheckbox
        title="Allow Git push requests to the repository"
        say="CI/CD job token can be used to authenticate a Git push to this repository, using the permissions of the user that started the job."
      />
      <GitlabCheckbox
        title="Allow cross-project Git push requests from allowlisted projects"
        say="CI/CD job tokens from projects on the allowlist with the admin_repositories permission can push to this repository."
      />
      <span class="gl-button">Save Changes</span>
    </GitlabScreen>
  );
}

/** The results repository's job token allowlist, the projects added to it. */
export function AllowlistSettings({ projects, aria }: { readonly projects: readonly string[]; readonly aria: CatalogText }) {
  const { translateKey } = usePageContext();
  return (
    <GitlabScreen
      aria={aria}
      title="Authorized groups and projects"
      say="Only this project and any groups and projects in the allowlist can access this project with a CI/CD job token."
    >
      <span class="gl-button gl-quiet">Add group or project</span>
      {projects.map((project, index) => (
        <div class="gl-row on">
          <span class="gl-path">{project}</span>
          <em class="gl-tag">{translateKey('hub.guide.mock.this')}</em>
        </div>
      ))}
    </GitlabScreen>
  );
}
