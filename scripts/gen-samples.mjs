// 生成「纸偶片场的合影授权」可编辑样本
// 样本 = 开场定义 + 可编辑字段，供纸偶动画编辑器载入。
import { writeFileSync, mkdirSync } from 'node:fs';
import { OPENING } from '../src/core.mjs';

const sample = {
  schema: 'paper-puppet.stage-sample',
  version: 1,
  id: 'paper-puppet-group-photo',
  title: OPENING.title,
  savedAs: '可编辑样本',
  stage: {
    location: OPENING.location,
    scene: OPENING.scene,
    backdrop: {
      paper: 'kraft',
      lamps: ['warm-top-left', 'cool-back-right'],
      set: '后台合影区：折幕、木台、挂起的脸谱',
    },
  },
  puppets: [
    {
      id: 'guestA',
      label: '来宾甲',
      role: '来宾',
      jointed: ['neck', 'waist', 'elbows', 'wrists'],
      faceplate: '脸谱·笑面客',
      removable: { mouth: '笑口嘴形', eyes: '弯月眼片' },
      marks: ['矮个', '圆肩', '指节粉笔灰'],
    },
    {
      id: 'guestB',
      label: '来宾乙',
      role: '来宾',
      jointed: ['neck', 'waist', 'elbows', 'wrists'],
      faceplate: '脸谱·笑面客',
      removable: { mouth: '笑口嘴形', eyes: '弯月眼片' },
      marks: ['高个', '左手腕布条', '鞋跟磨偏'],
    },
    {
      id: 'photographer',
      label: '摄影员',
      role: '摄影员',
      jointed: ['shoulders', 'wrists'],
      prop: '接触印样 1 张',
    },
  ],
  opening: OPENING,
  editableFields: OPENING.editable,
  constraints: {
    consentScope: 'class_album',
    requestScope: 'troupe_promo',
    materialsShared: true,
    printsAvailable: 1,
    sizes: ['A5', 'A3'],
  },
};

mkdirSync('samples', { recursive: true });
writeFileSync('samples/paper-puppet-group-photo.json', JSON.stringify(sample, null, 2) + '\n');
console.log('wrote samples/paper-puppet-group-photo.json');
