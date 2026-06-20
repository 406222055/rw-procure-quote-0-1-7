const state = {
  categories: [],
  requests: [],
  quotes: [],
  orders: [],
  filterCategoryId: '',
};

const money = new Intl.NumberFormat('zh-CN', {
  style: 'currency',
  currency: 'CNY',
});

const $ = (selector) => document.querySelector(selector);

document.addEventListener('DOMContentLoaded', () => {
  const requiredDate = new Date();
  requiredDate.setDate(requiredDate.getDate() + 21);
  $('#request-form').requiredDate.value = requiredDate.toISOString().slice(0, 10);

  const validUntil = new Date();
  validUntil.setDate(validUntil.getDate() + 10);
  $('#quote-form').validUntil.value = validUntil.toISOString().slice(0, 10);

  document.querySelectorAll('.nav-item').forEach((button) => {
    button.addEventListener('click', () => {
      document.querySelectorAll('.nav-item').forEach((item) => item.classList.remove('active'));
      button.classList.add('active');
      document.getElementById(button.dataset.target)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });

  $('#refresh-btn').addEventListener('click', loadOverview);
  $('#request-form').addEventListener('submit', createRequest);
  $('#quote-form').addEventListener('submit', createQuote);
  $('#category-form').addEventListener('submit', createCategory);
  $('#filter-category').addEventListener('change', onFilterChange);
  loadOverview();
});

async function loadOverview() {
  const data = await api('/api/overview');
  applyState(data);
  toast('数据已刷新');
}

async function createCategory(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const payload = {
    name: form.catName.value.trim(),
    parentId: form.catParentId.value,
  };
  const data = await api('/api/categories', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  applyState(data);
  form.reset();
  toast('品类已添加');
}

async function toggleCategory(categoryId) {
  const data = await api(`/api/categories/${categoryId}`, { method: 'PATCH' });
  applyState(data);
  toast('品类状态已切换');
}

async function updateCategory(categoryId, newName) {
  const trimmed = newName.trim();
  if (!trimmed) {
    toast('品类名称不能为空');
    return;
  }
  const data = await api(`/api/categories/${categoryId}`, {
    method: 'PUT',
    body: JSON.stringify({ name: trimmed }),
  });
  applyState(data);
  toast('品类已更新');
}

async function deleteCategory(categoryId) {
  try {
    const data = await api(`/api/categories/${categoryId}`, { method: 'DELETE' });
    applyState(data);
    toast('品类已删除');
  } catch (error) {
    toast(error.message);
  }
}

async function transferCategory(fromId) {
  const leafCats = state.categories.filter((c) => c.parentId !== '' && c.id !== fromId);
  const toId = leafCats.length > 0 ? leafCats[0].id : '';
  if (!toId) {
    toast('没有可转移的目标品类');
    return;
  }
  try {
    const data = await api(`/api/categories/${fromId}/transfer`, {
      method: 'POST',
      body: JSON.stringify({ toCategoryId: toId }),
    });
    applyState(data);
    toast('询价已转移到目标品类');
  } catch (error) {
    toast(error.message);
  }
}

function onFilterChange() {
  state.filterCategoryId = $('#filter-category').value;
  renderRequests();
}

async function createRequest(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const payload = {
    itemName: form.itemName.value.trim(),
    categoryId: form.categoryId.value,
    quantity: Number(form.quantity.value),
    unit: form.unit.value.trim(),
    budgetCents: toCents(form.budget.value),
    requiredDate: form.requiredDate.value,
    requester: form.requester.value.trim(),
    note: form.note.value.trim(),
  };
  const data = await api('/api/requests', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  applyState(data);
  form.reset();
  toast('询价单已创建');
}

async function createQuote(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const requestId = form.requestId.value;
  if (!requestId) {
    toast('请先选择询价单');
    return;
  }
  const payload = {
    supplierName: form.supplierName.value.trim(),
    unitPriceCents: toCents(form.unitPrice.value),
    freightCents: toCents(form.freight.value),
    leadDays: Number(form.leadDays.value),
    paymentTerms: form.paymentTerms.value.trim(),
    validUntil: form.validUntil.value,
    remark: form.remark.value.trim(),
  };
  const data = await api(`/api/requests/${requestId}/quotes`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  applyState(data);
  toast('报价已保存');
}

async function createOrder(requestId, quoteId) {
  const data = await api(`/api/requests/${requestId}/orders`, {
    method: 'POST',
    body: JSON.stringify({ quoteId }),
  });
  applyState(data);
  toast('采购订单已生成');
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || 'request failed');
  }
  return data;
}

function applyState(data) {
  state.categories = data.categories || [];
  state.requests = data.requests || [];
  state.quotes = data.quotes || [];
  state.orders = data.orders || [];
  renderMetrics();
  renderSelects();
  renderCategoryTree();
  renderFilterSelect();
  renderRequests();
}

function renderMetrics() {
  const openRequests = state.requests.filter((item) => item.status === 'quoting').length;
  const quoteCount = state.quotes.length;
  const orderCount = state.orders.length;
  const totalSpend = state.orders.reduce((sum, order) => sum + order.totalCents, 0);
  $('#metrics').innerHTML = [
    metric('待比价询价单', openRequests),
    metric('已收报价', quoteCount),
    metric('已生成订单', orderCount),
    metric('订单金额', formatCents(totalSpend)),
  ].join('');
}

function metric(label, value) {
  return `<div class="metric"><span>${escapeHTML(label)}</span><strong>${escapeHTML(String(value))}</strong></div>`;
}

function getCategoryName(categoryId) {
  const cat = state.categories.find((c) => c.id === categoryId);
  return cat ? cat.name : '';
}

function getCategoryPath(categoryId) {
  const cat = state.categories.find((c) => c.id === categoryId);
  if (!cat) return '';
  if (cat.parentId) {
    const parent = state.categories.find((c) => c.id === cat.parentId);
    return parent ? `${parent.name} / ${cat.name}` : cat.name;
  }
  return cat.name;
}

function renderSelects() {
  const quoting = state.requests.filter((item) => item.status === 'quoting');
  $('#quote-request-select').innerHTML = quoting.length
    ? quoting.map((request) => `<option value="${request.id}">${escapeHTML(request.itemName)} · ${request.quantity}${escapeHTML(request.unit)}</option>`).join('')
    : '<option value="">暂无可报价询价单</option>';

  const leafCats = state.categories.filter((c) => c.parentId !== '' && c.enabled);
  const currentVal = $('#request-category-select').value;
  $('#request-category-select').innerHTML = '<option value="">请选择品类</option>' +
    leafCats.map((c) => {
      const parent = state.categories.find((p) => p.id === c.parentId);
      const path = parent ? `${parent.name} / ${c.name}` : c.name;
      return `<option value="${c.id}"${c.id === currentVal ? ' selected' : ''}>${escapeHTML(path)}</option>`;
    }).join('');

  const rootCats = state.categories.filter((c) => c.parentId === '');
  const currentParent = $('#cat-parent-select').value;
  $('#cat-parent-select').innerHTML = '<option value="">作为一级品类</option>' +
    rootCats.map((c) => `<option value="${c.id}"${c.id === currentParent ? ' selected' : ''}>${escapeHTML(c.name)}</option>`).join('');
}

function renderFilterSelect() {
  const rootCats = state.categories.filter((c) => c.parentId === '');
  const current = $('#filter-category').value;
  $('#filter-category').innerHTML = '<option value="">全部品类</option>' +
    rootCats.map((c) => `<option value="${c.id}"${c.id === current ? ' selected' : ''}>${escapeHTML(c.name)}</option>`).join('');
}

function renderCategoryTree() {
  const rootCats = state.categories.filter((c) => c.parentId === '');
  if (!rootCats.length) {
    $('#category-tree').innerHTML = '<div class="empty">暂无品类，请先添加。</div>';
    return;
  }
  const requestCountByCategory = {};
  for (const req of state.requests) {
    requestCountByCategory[req.categoryId] = (requestCountByCategory[req.categoryId] || 0) + 1;
  }
  $('#category-tree').innerHTML = rootCats.map((root) => {
    const children = state.categories.filter((c) => c.parentId === root.id);
    const rootCount = requestCountByCategory[root.id] || 0;
    const childCountSum = children.reduce((s, c) => s + (requestCountByCategory[c.id] || 0), 0);
    const totalCount = rootCount + childCountSum;
    return `
      <div class="cat-group">
        <div class="cat-row cat-root${root.enabled ? '' : ' disabled'}">
          <div class="cat-info">
            <span class="cat-name" data-cat-id="${root.id}">${escapeHTML(root.name)}</span>
            <span class="badge">${totalCount} 询价</span>
          </div>
          <div class="cat-actions">
            <button class="ghost-button cat-toggle" data-toggle="${root.id}">${root.enabled ? '停用' : '启用'}</button>
            <button class="ghost-button cat-edit" data-edit="${root.id}">编辑</button>
            <button class="ghost-button cat-delete danger" data-delete="${root.id}">删除</button>
          </div>
        </div>
        ${children.map((child) => {
          const childCount = requestCountByCategory[child.id] || 0;
          return `
            <div class="cat-row cat-child${child.enabled ? '' : ' disabled'}">
              <div class="cat-info">
                <span class="cat-indent">└</span>
                <span class="cat-name" data-cat-id="${child.id}">${escapeHTML(child.name)}</span>
                <span class="badge">${childCount} 询价</span>
              </div>
              <div class="cat-actions">
                <button class="ghost-button cat-toggle" data-toggle="${child.id}">${child.enabled ? '停用' : '启用'}</button>
                <button class="ghost-button cat-edit" data-edit="${child.id}">编辑</button>
                <button class="ghost-button cat-delete danger" data-delete="${child.id}">删除</button>
                ${childCount > 0 ? `<button class="ghost-button cat-transfer" data-transfer="${child.id}">转移询价</button>` : ''}
              </div>
            </div>
          `;
        }).join('')}
        ${rootCount > 0 ? `
          <div class="cat-row cat-child disabled">
            <div class="cat-info">
              <span class="cat-indent">└</span>
              <span style="color:var(--warn);">一级品类本身有 ${rootCount} 条询价，建议转移到子品类</span>
            </div>
            <div class="cat-actions">
              <button class="ghost-button cat-transfer" data-transfer="${root.id}">转移询价</button>
            </div>
          </div>
        ` : ''}
      </div>
    `;
  }).join('');

  document.querySelectorAll('[data-toggle]').forEach((btn) => {
    btn.addEventListener('click', () => toggleCategory(btn.dataset.toggle).catch((e) => toast(e.message)));
  });
  document.querySelectorAll('[data-edit]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const catId = btn.dataset.edit;
      const cat = state.categories.find((c) => c.id === catId);
      if (!cat) return;
      const newName = prompt('修改品类名称：', cat.name);
      if (newName !== null && newName.trim()) {
        updateCategory(catId, newName).catch((e) => toast(e.message));
      }
    });
  });
  document.querySelectorAll('[data-delete]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (confirm('确定删除该品类？已关联询价单的品类需先解除关联。')) {
        deleteCategory(btn.dataset.delete).catch((e) => toast(e.message));
      }
    });
  });
  document.querySelectorAll('[data-transfer]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const fromId = btn.dataset.transfer;
      const leafCats = state.categories.filter((c) => c.parentId !== '' && c.id !== fromId);
      if (!leafCats.length) {
        toast('没有可转移的目标品类');
        return;
      }
      const options = leafCats.map((c) => {
        const parent = state.categories.find((p) => p.id === c.parentId);
        return `${parent ? parent.name + ' / ' : ''}${c.name}`;
      });
      const choice = prompt(`选择目标品类（输入序号）：\n${options.map((o, i) => `${i + 1}. ${o}`).join('\n')}`);
      const idx = Number(choice) - 1;
      if (idx >= 0 && idx < leafCats.length) {
        transferToCategory(fromId, leafCats[idx].id);
      }
    });
  });
}

async function transferToCategory(fromId, toId) {
  try {
    const data = await api(`/api/categories/${fromId}/transfer`, {
      method: 'POST',
      body: JSON.stringify({ toCategoryId: toId }),
    });
    applyState(data);
    toast('询价已转移');
  } catch (error) {
    toast(error.message);
  }
}

function renderRequests() {
  let filtered = state.requests;
  if (state.filterCategoryId) {
    const childIDs = new Set([state.filterCategoryId]);
    for (const c of state.categories) {
      if (c.parentId === state.filterCategoryId) {
        childIDs.add(c.id);
      }
    }
    filtered = filtered.filter((r) => childIDs.has(r.categoryId));
  }
  if (!filtered.length) {
    $('#request-list').innerHTML = '<div class="empty">暂无询价单。</div>';
    return;
  }
  $('#request-list').innerHTML = filtered.map(renderRequestCard).join('');
  document.querySelectorAll('[data-order]').forEach((button) => {
    button.addEventListener('click', () => {
      createOrder(button.dataset.requestId, button.dataset.quoteId).catch((error) => toast(error.message));
    });
  });
}

function renderRequestCard(request) {
  const quotes = state.quotes.filter((quote) => quote.requestId === request.id);
  const order = state.orders.find((item) => item.requestId === request.id);
  const statusBadge = order
    ? `<span class="badge done">已下单 ${escapeHTML(order.orderNo)}</span>`
    : '<span class="badge warn">报价中</span>';
  const catPath = getCategoryPath(request.categoryId);
  const catBadge = catPath ? `<span class="badge done">${escapeHTML(catPath)}</span>` : '';
  return `
    <article class="request-card">
      <div class="request-head">
        <div>
          <h3>${escapeHTML(request.itemName)}</h3>
          <div class="request-meta">
            ${catBadge}
            <span class="badge">${request.quantity}${escapeHTML(request.unit)}</span>
            <span class="badge">预算 ${formatCents(request.budgetCents)}</span>
            <span class="badge">需求 ${escapeHTML(request.requiredDate)}</span>
            <span class="badge">申请 ${escapeHTML(request.requester)}</span>
            ${statusBadge}
          </div>
        </div>
        <div>${quotes.length} 家报价</div>
      </div>
      ${quotes.length ? renderQuoteTable(request, quotes, order) : '<div class="empty">尚未录入供应商报价。</div>'}
    </article>
  `;
}

function renderQuoteTable(request, quotes, order) {
  return `
    <table class="quote-table">
      <thead>
        <tr>
          <th>供应商</th>
          <th>单价</th>
          <th>运费</th>
          <th>总价</th>
          <th>交期</th>
          <th>付款</th>
          <th>操作</th>
        </tr>
      </thead>
      <tbody>
        ${quotes.map((quote) => `
          <tr>
            <td>${escapeHTML(quote.supplierName)} ${quote.isRecommended ? '<span class="badge done">推荐</span>' : ''}</td>
            <td>${formatCents(quote.unitPriceCents)}</td>
            <td>${formatCents(quote.freightCents)}</td>
            <td><strong>${formatCents(quote.totalCents)}</strong></td>
            <td>${quote.leadDays} 天</td>
            <td>${escapeHTML(quote.paymentTerms)}</td>
            <td>
              <button class="order-button" data-order data-request-id="${request.id}" data-quote-id="${quote.id}" ${order ? 'disabled' : ''}>
                ${order ? '已下单' : '生成订单'}
              </button>
            </td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  `;
}

function formatCents(cents) {
  return money.format((Number(cents) || 0) / 100);
}

function toCents(value) {
  return Math.round(Number(value || 0) * 100);
}

function toast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.remove('show'), 1800);
}

function escapeHTML(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}
